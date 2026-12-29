import { spawnSync } from 'node:child_process';
import os from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const repoRoot = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../..');
const positional = [];
const options = {};
for (let index = 0; index < process.argv.slice(2).length; index += 1) {
  const item = process.argv[index + 2];
  if (!item.startsWith('--')) {
    positional.push(item);
    continue;
  }
  const key = item.slice(2);
  const value = process.argv[index + 3];
  if (!value || value.startsWith('--')) throw new Error(`missing value for --${key}`);
  options[key] = value;
  index += 1;
}

const [configDir, flowId, workspace, promptFile, out] = positional;
if (!out) {
  throw new Error(
    'usage: run-benchmark.mjs <config-dir> <flow-id> <workspace> <prompt-file> <out> [--opendesk <path>]',
  );
}

const opendeskPath =
  options.opendesk ??
  process.env.OPENDESK_PATH ??
  path.resolve(repoRoot, '../OpenDesk');
const sourceConfig =
  configDir ?? process.env.OPENDESK_CONFIG_DIR ?? path.join(os.homedir(), '.opendesk');
const result = spawnSync(
  path.join(repoRoot, 'bin', 'opendesk-group'),
  [
    'run',
    '--opendesk',
    opendeskPath,
    '--config-dir',
    sourceConfig,
    '--flow-id',
    flowId,
    '--workspace',
    workspace,
    '--prompt-file',
    promptFile,
    '--out',
    out,
    '--mode',
    'explicit',
  ],
  { cwd: repoRoot, stdio: 'inherit' },
);
process.exit(result.status ?? 1);
