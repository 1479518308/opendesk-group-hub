#!/usr/bin/env node
import fs from 'node:fs';
import path from 'node:path';
import { spawn } from 'node:child_process';
import { fileURLToPath } from 'node:url';
import { cloneFlow } from './clone.js';
import { initGroup } from './init-group.js';
import { listFlows } from './list.js';
import { formatInspect, inspectRun } from './inspect.js';

type Args = Record<string, string | boolean | undefined>;

function parseArgs(argv: string[]): { command?: string; args: Args } {
  const [command, ...rest] = argv;
  const args: Args = {};
  for (let index = 0; index < rest.length; index += 1) {
    const item = rest[index];
    if (!item.startsWith('--')) continue;
    const key = item.slice(2);
    const next = rest[index + 1];
    if (next && !next.startsWith('--')) {
      args[key] = next;
      index += 1;
    } else {
      args[key] = true;
    }
  }
  return { command, args };
}

function required(args: Args, key: string): string {
  const value = args[key];
  if (typeof value !== 'string' || !value) throw new Error(`missing --${key}`);
  return value;
}

function print(value: unknown): void {
  process.stdout.write(
    typeof value === 'string' ? `${value}\n` : `${JSON.stringify(value, null, 2)}\n`,
  );
}

async function run(args: Args): Promise<number> {
  const opendesk = required(args, 'opendesk');
  const configDir = required(args, 'config-dir');
  const flowId = required(args, 'flow-id');
  const workspace = required(args, 'workspace');
  const out = required(args, 'out');
  const prompt =
    typeof args.prompt === 'string'
      ? args.prompt
      : typeof args['prompt-file'] === 'string'
        ? fs.readFileSync(args['prompt-file'], 'utf8')
        : (() => {
            throw new Error('provide --prompt or --prompt-file');
          })();

  fs.mkdirSync(workspace, { recursive: true });
  fs.mkdirSync(out, { recursive: true });
  const runner = fileURLToPath(new URL('./runtime/node-runner.ts', import.meta.url));
  const child = spawn(
    process.execPath,
    ['--import', 'tsx', runner],
    {
      stdio: 'inherit',
      env: {
        ...process.env,
        GROUP_HUB_OPENDESK: path.resolve(opendesk),
        GROUP_HUB_CONFIG_DIR: path.resolve(configDir),
        GROUP_HUB_FLOW_ID: flowId,
        GROUP_HUB_WORKSPACE: path.resolve(workspace),
        GROUP_HUB_OUT: path.resolve(out),
        GROUP_HUB_PROMPT: prompt,
        GROUP_HUB_OBJECTIVE:
          typeof args.objective === 'string' ? args.objective : '',
        GROUP_HUB_MODE: String(args.mode ?? 'explicit'),
        GROUP_HUB_UNTIL: String(args.until ?? 'delivered'),
        GROUP_HUB_TIMEOUT: String(args.timeout ?? 1_800),
        GROUP_HUB_IDLE_TIMEOUT: String(args['idle-timeout'] ?? 0),
        GROUP_HUB_SHARED_PLANE_URL:
          typeof args['shared-plane-url'] === 'string'
            ? args['shared-plane-url']
            : '',
        GROUP_HUB_WATCH: args.watch === true ? '1' : '',
      },
    },
  );

  return await new Promise<number>((resolve) => {
    child.once('exit', (code, signal) => resolve(code ?? (signal ? 1 : 0)));
    child.once('error', () => resolve(1));
  });
}

async function main(): Promise<number> {
  const { command, args } = parseArgs(process.argv.slice(2));
  switch (command) {
    case 'list':
      print(listFlows(required(args, 'config-dir')));
      return 0;
    case 'clone':
      print(
        cloneFlow({
          sourceConfig: required(args, 'source-config'),
          flowId: required(args, 'flow-id'),
          out: required(args, 'out'),
          workspace: typeof args.workspace === 'string' ? args.workspace : undefined,
          model: typeof args.model === 'string' ? args.model : undefined,
          memory: args.memory === 'keep' ? 'keep' : 'reset',
          preserveFlowId: args['preserve-flow-id'] === true,
        }),
      );
      return 0;
    case 'init':
      print(
        initGroup({
          sourceConfig: required(args, 'source-config'),
          spec: required(args, 'spec'),
          out: required(args, 'out'),
          workspace: typeof args.workspace === 'string' ? args.workspace : undefined,
          model: typeof args.model === 'string' ? args.model : undefined,
        }),
      );
      return 0;
    case 'run':
      return await run(args);
    case 'inspect': {
      const minimum =
        typeof args['min-contributors'] === 'string'
          ? Number(args['min-contributors'])
          : 1;
      const report = inspectRun(
        required(args, 'run-dir'),
        args['assert-collab'] === true,
        minimum,
      );
      print(args.format === 'markdown' ? formatInspect(report) : report);
      return 0;
    }
    default:
      throw new Error('usage: opendesk-group list|clone|init|run|inspect');
  }
}

main()
  .then((code) => {
    process.exitCode = code;
  })
  .catch((error) => {
    console.error(error instanceof Error ? error.message : error);
    process.exitCode = 1;
  });
