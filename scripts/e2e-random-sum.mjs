import { spawnSync } from 'node:child_process';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const repoRoot = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const defaults = {
  configDir: process.env.OPENDESK_CONFIG_DIR ?? path.join(os.homedir(), '.opendesk'),
  opendeskPath: process.env.OPENDESK_PATH ?? path.resolve(repoRoot, '../OpenDesk'),
  cloneOut: '/tmp/opendesk-group-hub-random-sum',
  workspace: '/tmp/opendesk-group-hub-e2e-workspace',
  proof: '/tmp/opendesk-group-hub-e2e-proof',
};

function parseOptions(argv) {
  const options = { ...defaults };
  for (let index = 0; index < argv.length; index += 1) {
    const item = argv[index];
    if (!item.startsWith('--')) continue;
    const key = item.slice(2);
    const value = argv[index + 1];
    if (!value || value.startsWith('--')) throw new Error(`missing value for --${key}`);
    index += 1;
    const target = {
      'config-dir': 'configDir',
      opendesk: 'opendeskPath',
      'clone-out': 'cloneOut',
      workspace: 'workspace',
      proof: 'proof',
    }[key];
    if (!target) throw new Error(`unknown option --${key}`);
    options[target] = value;
  }
  return options;
}

function runCli(args) {
  const result = spawnSync(path.join(repoRoot, 'bin', 'opendesk-group'), args, {
    cwd: repoRoot,
    stdio: 'inherit',
  });
  if ((result.status ?? 1) !== 0) process.exit(result.status ?? 1);
}

const options = parseOptions(process.argv.slice(2));
const promptFile = path.join(repoRoot, 'cases/random-sum-collab/prompt.md');
fs.rmSync(options.proof, { recursive: true, force: true });
runCli([
  'init',
  '--source-config',
  options.configDir,
  '--spec',
  path.join(repoRoot, 'cases/random-sum-collab/team.json'),
  '--out',
  options.cloneOut,
  '--workspace',
  options.workspace,
]);

const flowId = JSON.parse(
  fs.readFileSync(path.join(options.cloneOut, 'clone-manifest.json'), 'utf8'),
).runFlowId;
runCli([
  'run',
  '--opendesk',
  options.opendeskPath,
  '--config-dir',
  options.cloneOut,
  '--flow-id',
  flowId,
  '--workspace',
  options.workspace,
  '--prompt-file',
  promptFile,
  '--out',
  options.proof,
  '--mode',
  'explicit',
  '--until',
  'delivered',
  '--timeout',
  '1800',
]);
runCli([
  'inspect',
  '--run-dir',
  options.proof,
  '--format',
  'markdown',
  '--assert-collab',
]);

const verifier = spawnSync(
  process.execPath,
  [path.join(repoRoot, 'cases/random-sum-collab/verify.mjs'), path.join(options.proof, 'trajectory.json')],
  { cwd: repoRoot, stdio: 'inherit' },
);
process.exit(verifier.status ?? 1);
