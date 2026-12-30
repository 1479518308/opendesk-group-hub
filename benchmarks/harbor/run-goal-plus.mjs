#!/usr/bin/env node
import fs from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import { spawn } from 'node:child_process';
import { fileURLToPath } from 'node:url';

const repoRoot = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../..');

function parseArgs(argv) {
  const args = {};
  for (let index = 0; index < argv.length; index += 1) {
    const item = argv[index];
    if (!item.startsWith('--')) continue;
    const key = item.slice(2);
    const value = argv[index + 1];
    if (!value || value.startsWith('--')) throw new Error(`missing value for --${key}`);
    args[key] = value;
    index += 1;
  }
  return args;
}

function required(args, key, fallback) {
  const value = args[key] ?? fallback;
  if (!value) throw new Error(`missing --${key}`);
  return path.resolve(value);
}

function run(command, argv, options = {}) {
  return new Promise((resolve, reject) => {
    const child = spawn(command, argv, {
      cwd: options.cwd ?? repoRoot,
      env: { ...process.env, ...(options.env ?? {}) },
      stdio: 'inherit',
    });
    child.once('error', reject);
    child.once('exit', (code, signal) => {
      resolve({ code: code ?? 1, signal });
    });
  });
}

async function copyTree(source, target) {
  await fs.rm(target, { recursive: true, force: true });
  await fs.mkdir(target, { recursive: true });
  await fs.cp(source, target, { recursive: true, force: true });
}

async function copyWorkspaceIntoTask(workspace, task) {
  const entries = await fs.readdir(workspace, { withFileTypes: true });
  for (const entry of entries) {
    if (entry.name === '.git' || entry.name === '.harbor-input-seeded') continue;
    await fs.cp(
      path.join(workspace, entry.name),
      path.join(task, entry.name),
      { recursive: true, force: true },
    );
  }
}

async function installHarborSkill(config, manifest) {
  const skill = path.join(repoRoot, 'skills', 'harbor');
  for (const staffId of Object.values(manifest.staffIdMap)) {
    const target = path.join(
      config,
      'apps',
      'agentoffice',
      'staffs',
      staffId,
      'agent',
      'skills',
      'harbor',
    );
    await fs.mkdir(path.dirname(target), { recursive: true });
    await fs.cp(skill, target, { recursive: true, force: true });
  }
}

async function findFiles(root, names, result = []) {
  let entries;
  try {
    entries = await fs.readdir(root, { withFileTypes: true });
  } catch {
    return result;
  }
  for (const entry of entries) {
    const file = path.join(root, entry.name);
    if (entry.isDirectory()) await findFiles(file, names, result);
    else if (names.has(entry.name)) result.push(file);
  }
  return result;
}

async function readVerifierSummary(jobs) {
  const files = await findFiles(jobs, new Set(['ctrf.json', 'reward-details.json', 'reward.json', 'reward.txt']));
  const latest = (name) => files
    .filter((file) => path.basename(file) === name)
    .sort()
    .at(-1);
  const readJson = async (file) => {
    if (!file) return undefined;
    try { return JSON.parse(await fs.readFile(file, 'utf8')); } catch { return undefined; }
  };
  const ctrf = await readJson(latest('ctrf.json'));
  const details = await readJson(latest('reward-details.json'));
  const rewardJson = await readJson(latest('reward.json'));
  const summary = ctrf?.results?.summary;
  return {
    reward: details?.reward?.score ?? rewardJson?.reward,
    total: summary?.tests,
    passed: summary?.passed,
    failed: summary?.failed,
    rewardDetails: latest('reward-details.json'),
    ctrf: latest('ctrf.json'),
  };
}

async function main() {
  const args = parseArgs(process.argv.slice(2));
  const taskSource = required(args, 'task');
  const sourceConfig = required(
    args,
    'source-config',
    process.env.OPENDESK_CONFIG_DIR ?? path.join(os.homedir(), '.opendesk'),
  );
  const opendesk = required(
    args,
    'opendesk',
    process.env.OPENDESK_PATH ?? path.resolve(repoRoot, '../OpenDesk'),
  );
  const flowId = args['flow-id'];
  if (!flowId) throw new Error('missing --flow-id');

  const runRoot = path.resolve(
    args['run-dir'] ?? await fs.mkdtemp(path.join(os.tmpdir(), 'opendesk-group-hub-harbor-')),
  );
  const task = path.join(runRoot, 'task');
  const workspace = path.join(runRoot, 'workspace');
  const config = path.join(runRoot, 'config');
  const groupOut = path.join(runRoot, 'group-run');
  const jobs = path.resolve(args['jobs-dir'] ?? path.join(runRoot, 'jobs'));
  const promptFile = path.join(workspace, 'instruction.md');
  const group = path.join(repoRoot, 'bin', 'opendesk-group');
  const harbor = args.harbor ?? process.env.HARBOR_BIN ?? '/data/disk/yiyanzhi/tb41/harbor';

  await fs.access(path.join(taskSource, 'task.toml'));
  await copyTree(taskSource, task);
  // Harbor builds the task container's /app from task/environment, not from
  // the task metadata directory itself. Keep Goal Plus on that exact input
  // tree so the later verifier sees the files the Flow actually changed.
  await copyTree(path.join(task, 'environment'), workspace);

  const clone = await run(group, [
    'clone',
    '--source-config', sourceConfig,
    '--flow-id', flowId,
    '--out', config,
    '--workspace', workspace,
    '--memory', 'reset',
  ]);
  if (clone.code !== 0) throw new Error(`opendesk-group clone failed (${clone.code})`);

  const manifest = JSON.parse(await fs.readFile(path.join(config, 'clone-manifest.json'), 'utf8'));
  await installHarborSkill(config, manifest);
  const runResult = await run(group, [
    'run',
    '--opendesk', opendesk,
    '--config-dir', config,
    '--flow-id', manifest.runFlowId,
    '--workspace', workspace,
    '--prompt-file', path.join(task, 'instruction.md'),
    '--out', groupOut,
    '--mode', args.mode ?? 'explicit',
    '--until', args.until ?? 'delivered',
    '--timeout', args.timeout ?? '1800',
  ]);
  if (runResult.code !== 0) throw new Error(`opendesk-group run failed (${runResult.code})`);

  const inspect = await run(group, [
    'inspect',
    '--run-dir', groupOut,
    '--assert-collab',
    '--format', 'markdown',
  ]);
  if (inspect.code !== 0) throw new Error(`opendesk-group inspect failed (${inspect.code})`);

  await copyWorkspaceIntoTask(workspace, path.join(task, 'environment'));
  await fs.mkdir(jobs, { recursive: true });
  const verify = await run(harbor, [
    'run',
    '--path', task,
    '--agent', 'nop',
    '--jobs-dir', jobs,
    '-k', '1',
    '-n', '1',
  ], { cwd: path.dirname(harbor) });
  const verification = await readVerifierSummary(jobs);

  const result = {
    task: taskSource,
    flowId: manifest.runFlowId,
    runDir: runRoot,
    trajectory: path.join(groupOut, 'trajectory.json'),
    jobs,
    harborExitCode: verify.code,
    harborSignal: verify.signal,
    verification,
  };
  await fs.writeFile(path.join(runRoot, 'result.json'), `${JSON.stringify(result, null, 2)}\n`);
  process.stdout.write(`group-hub run: ${runRoot}\n`);
  process.stdout.write(`harbor verifier exit: ${verify.code}\n`);
  if (verification.total !== undefined) {
    process.stdout.write(`verifier: ${verification.passed}/${verification.total} passed, reward=${verification.reward ?? 'unknown'}\n`);
  }
  process.exitCode = verify.code;
}

main().catch((error) => {
  console.error(error instanceof Error ? error.message : String(error));
  process.exitCode = 1;
});
