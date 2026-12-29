import fs from 'node:fs';
import path from 'node:path';

const SECRET_KEYS = new Set([
  'apikey',
  'accesstoken',
  'authtoken',
  'token',
  'secret',
  'password',
  'authorization',
  'privatekey',
]);

const TOKEN_COUNTER_KEYS = new Set([
  'inputtokens',
  'outputtokens',
  'cachereadinputtokens',
  'totaltokens',
  'maxtokens',
]);

const INLINE_SECRET = /(?:sk-[A-Za-z0-9_-]{8,}|Bearer\s+[A-Za-z0-9._~+/=-]+)/gi;

function normalizedKey(key: string): string {
  return key.toLowerCase().replace(/[-_.]/g, '');
}

function isSecretKey(key: string): boolean {
  const normalized = normalizedKey(key);
  return !TOKEN_COUNTER_KEYS.has(normalized) && SECRET_KEYS.has(normalized);
}

function redactString(value: string): string {
  return value.replace(INLINE_SECRET, '[REDACTED]');
}

export function redactSecrets(value: unknown): unknown {
  if (typeof value === 'string') return redactString(value);
  if (Array.isArray(value)) return value.map((item) => redactSecrets(item));

  if (value && typeof value === 'object') {
    const out: Record<string, unknown> = {};
    for (const [key, item] of Object.entries(value)) {
      out[key] = isSecretKey(key) ? '[REDACTED]' : redactSecrets(item);
    }
    return out;
  }

  return value;
}

export function sanitizeSetting(input: unknown, model?: string): Record<string, unknown> {
  const setting = structuredClone(input as Record<string, unknown>);

  if (model) {
    setting.default_model = model;
    setting.default_quick_model = model;
  }

  const applications = (setting.applications ??= {}) as Record<string, any>;
  applications.agentoffice = { ...(applications.agentoffice ?? {}), projectBoard: { enabled: true } };
  // Runtime needs credentials, while reports and repository artifacts must not contain them.
  // This function returns runtime-safe settings with provider values preserved in isolated /tmp config.
  const runtime = structuredClone(setting) as Record<string, any>;
  runtime.debug = { ...(runtime.debug ?? {}), log_raw_llm_request: false };
  runtime.task_config = { ...(runtime.task_config ?? {}), shell_sandboxed: false };
  runtime.applications.agentgate = { ...(runtime.applications.agentgate ?? {}), enabled: false };
  runtime.applications.agentoffice = { ...(runtime.applications.agentoffice ?? {}), projectBoard: { enabled: true } };
  return runtime;
}

export function sanitizedForReport(input: unknown): unknown {
  return redactSecrets(input);
}

export function disableStaffLocalServices(staff: any): any {
  const out = structuredClone(staff);
  out.local_service = { ...(out.local_service ?? {}), enabled: false };
  out.localService = { ...(out.localService ?? {}), enabled: false };
  return out;
}

export function cleanTree(root: string, relativePaths: string[]): void {
  for (const rel of relativePaths) {
    const target = path.join(root, rel);
    try {
      fs.rmSync(target, { recursive: true, force: true });
    } catch {
      // Best effort cleanup for files that may disappear during a run.
    }
  }
}

export function removeMetadataChatTaskId(value: any): any {
  if (Array.isArray(value)) return value.map(removeMetadataChatTaskId);

  if (value && typeof value === 'object') {
    const out: any = {};
    for (const [key, item] of Object.entries(value)) {
      if (key !== 'chat_task_id' && key !== 'metadata.chat_task_id') {
        out[key] = removeMetadataChatTaskId(item);
      }
    }
    return out;
  }

  return value;
}
