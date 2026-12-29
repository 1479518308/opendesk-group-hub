import fs from 'node:fs';
import path from 'node:path';
import { execFileSync } from 'node:child_process';
import { sanitizedForReport } from './sanitize.js';
import { agentOfficeRoot } from './clone.js';

function readJson(file: string, fallback: any = undefined): any {
  try {
    return JSON.parse(fs.readFileSync(file, 'utf8'));
  } catch {
    return fallback;
  }
}

function readJsonl(file: string): any[] {
  try {
    return fs
      .readFileSync(file, 'utf8')
      .split(/\r?\n/)
      .filter(Boolean)
      .map((line) => JSON.parse(line));
  } catch {
    return [];
  }
}

function copyIf(source: string, target: string): any {
  const value = readJson(source);
  if (value !== undefined) {
    fs.writeFileSync(target, `${JSON.stringify(sanitizedForReport(value), null, 2)}\n`);
  }
  return value;
}

function gitSnapshot(workspace: string | undefined): any {
  if (!workspace) return { unavailable: true };
  try {
    return {
      status: execFileSync('git', ['status', '--short', '--branch'], {
        cwd: workspace,
        encoding: 'utf8',
        stdio: ['ignore', 'pipe', 'ignore'],
      }),
      main: execFileSync('git', ['rev-parse', 'HEAD'], {
        cwd: workspace,
        encoding: 'utf8',
        stdio: ['ignore', 'pipe', 'ignore'],
      }).trim(),
    };
  } catch {
    return { unavailable: true };
  }
}

export function exportTrajectory(options: {
  configDir: string;
  flowId: string;
  out: string;
  workspace?: string;
  startedAt: string;
  finishedAt: string;
  status: string;
  failure?: string;
  projectId?: string;
}): any {
  const out = path.resolve(options.out);
  fs.mkdirSync(out, { recursive: true });
  const app = agentOfficeRoot(options.configDir);
  const flowDir = path.join(app, 'flows', options.flowId);
  const flow = readJson(path.join(flowDir, 'flow.json'), {});
  const messages = readJsonl(path.join(flowDir, 'messages.jsonl'));
  const reading = readJson(path.join(flowDir, 'reading.json'), {});
  const projects = readJson(path.join(flowDir, 'projects.json'), {});
  const gpRoot = options.projectId
    ? path.join(flowDir, 'resources/.gp/projects', options.projectId)
    : undefined;
  const gp = gpRoot && path.join(gpRoot, 'project.json');
  const sharedPlane = gp && readJson(gp, undefined);

  if (sharedPlane && gpRoot) {
    for (const folder of ['evidence', 'messages']) {
      const directory = path.join(gpRoot, folder);
      sharedPlane[folder] = fs.existsSync(directory)
        ? fs
            .readdirSync(directory)
            .filter((file) => file.endsWith('.json'))
            .map((file) => readJson(path.join(directory, file)))
            .filter(Boolean)
        : [];
    }
  }

  const staffUsage: Record<string, unknown> = {};
  const staffRoot = path.join(app, 'staffs');
  for (const id of flow.memberIds ?? []) {
    const metadata = readJson(
      path.join(staffRoot, id, 'protected/metadata.json'),
      {},
    );
    const usage = metadata?.usage_summary ?? {};
    staffUsage[id] = {
      input_tokens: Number(usage.input_tokens ?? 0),
      output_tokens: Number(usage.output_tokens ?? 0),
      cache_read_input_tokens: Number(usage.cache_read_input_tokens ?? 0),
      request_count: Number(usage.request_count ?? 0),
      ...(usage.updated_at ? { updated_at: usage.updated_at } : {}),
    };
  }

  const trajectory = {
    status: options.status,
    failure: options.failure,
    flowId: options.flowId,
    projectId: options.projectId ?? projects.currentProjectId ?? null,
    startedAt: options.startedAt,
    finishedAt: options.finishedAt,
    durationMs:
      new Date(options.finishedAt).getTime() - new Date(options.startedAt).getTime(),
    flow: sanitizedForReport(flow),
    messages: sanitizedForReport(messages),
    readingState: sanitizedForReport(reading),
    projectView: sanitizedForReport(projects),
    sharedPlane: sanitizedForReport(sharedPlane),
    staffUsage,
    git: gitSnapshot(options.workspace),
  };

  fs.writeFileSync(
    path.join(out, 'trajectory.json'),
    `${JSON.stringify(trajectory, null, 2)}\n`,
  );
  if (gpRoot && fs.existsSync(gpRoot)) {
    fs.rmSync(path.join(out, 'shared-plane'), { recursive: true, force: true });
    fs.cpSync(gpRoot, path.join(out, 'shared-plane'), { recursive: true });
  }
  copyIf(path.join(flowDir, 'reading.json'), path.join(out, 'reading-state.json'));
  copyIf(path.join(flowDir, 'projects.json'), path.join(out, 'project-view.json'));
  return trajectory;
}
