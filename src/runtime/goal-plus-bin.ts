import fs from 'node:fs';
import path from 'node:path';
import { chmodSync } from 'node:fs';

function shellQuote(value: string): string {
  return `'${value.replaceAll("'", "'\\''")}'`;
}

export function resolveGoalPlusBinary(
  opendeskPath: string,
  env: NodeJS.ProcessEnv = process.env,
): string {
  const override = env.OPENDESK_GOAL_PLUS_BIN?.trim();
  if (override) return path.resolve(override);

  const executable = process.platform === 'win32' ? 'goal-plus-host.exe' : 'goal-plus-host';
  return path.join(
    path.resolve(opendeskPath),
    'dist',
    'goal-plus',
    `${process.platform}-${process.arch}`,
    executable,
  );
}

export function ensureGoalPlusWrapper(
  opendeskPath: string,
  outDir: string,
  options: { sharedPlaneUrl?: string; env?: NodeJS.ProcessEnv } = {},
): string | undefined {
  const env = options.env ?? process.env;
  if (options.sharedPlaneUrl?.trim() || env.OPENDESK_SHARED_PLANE_URL?.trim()) {
    return undefined;
  }

  const binary = resolveGoalPlusBinary(opendeskPath, env);
  if (!fs.existsSync(binary)) {
    throw new Error(`goal-plus-host not found: ${binary}`);
  }

  fs.mkdirSync(outDir, { recursive: true });
  const wrapper = path.join(outDir, 'goal-plus-shared-plane');
  const pidFile = `${wrapper}.pid`;
  const contents = [
    '#!/bin/sh',
    `printf '%s\\n' "$$" > ${shellQuote(pidFile)}`,
    `exec ${shellQuote(binary)} "$@"`,
    '',
  ].join('\n');
  fs.writeFileSync(wrapper, contents);
  chmodSync(wrapper, 0o755);
  return wrapper;
}
