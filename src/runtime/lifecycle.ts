import fs from 'node:fs';
import path from 'node:path';
import { execFileSync } from 'node:child_process';

export function isUntilSatisfied(
  until: string,
  candidate: unknown,
): boolean {
  if (until === 'delivered') return candidate === 'delivered' || candidate === 'completed';
  if (until === 'completed') return candidate === 'completed';
  return candidate === until;
}

export function hasRetryFailure(reading: any): boolean {
  return (reading?.members ?? []).some(
    (member: any) => member.retryBatchId || member.retryFailure,
  );
}

export function hasActiveReading(reading: any): boolean {
  return (reading?.members ?? []).some((member: any) =>
    ['working', 'retrying'].includes(member.activity?.state),
  );
}

export async function waitForStable<T>(
  read: () => Promise<T>,
  equal: (previous: T, next: T) => boolean,
  timeoutMs: number,
  intervalMs = 1_000,
  requiredStableReads = 2,
): Promise<T> {
  const deadline = Date.now() + timeoutMs;
  let previous = await read();
  let stableReads = 1;

  while (Date.now() < deadline && stableReads < requiredStableReads) {
    await new Promise((resolve) => setTimeout(resolve, intervalMs));
    const next = await read();
    stableReads = equal(previous, next) ? stableReads + 1 : 1;
    previous = next;
  }
  if (stableReads < requiredStableReads) {
    throw new Error('timed out waiting for a stable value');
  }
  return previous;
}

function processLines(): string[] {
  try {
    return execFileSync('ps', ['-axo', 'pid=,command='], { encoding: 'utf8' })
      .split('\n')
      .filter(Boolean);
  } catch {
    return [];
  }
}

function processId(line: string): number | undefined {
  const value = Number(line.trim().split(/\s+/, 1)[0]);
  return Number.isInteger(value) && value > 0 ? value : undefined;
}

export function selectGoalPlusPids(
  lines: string[],
  tracked: Iterable<number>,
  configDir: string,
  currentPid = process.pid,
): number[] {
  const commands = new Map<number, string>();
  for (const line of lines) {
    const pid = processId(line);
    const command = line.trim().split(/\s+/, 2)[1];
    if (pid && command) commands.set(pid, command);
  }

  const isGoalPlus = (pid: number): boolean => {
    const command = commands.get(pid);
    return Boolean(command && /^goal-plus-host(?:\.exe)?$/.test(path.basename(command)));
  };
  const selected = new Set<number>();
  for (const pid of tracked) {
    if (pid !== currentPid && isGoalPlus(pid)) selected.add(pid);
  }
  for (const [pid] of commands) {
    if (pid !== currentPid && isGoalPlus(pid)) {
      const line = lines.find((entry) => processId(entry) === pid) ?? '';
      if (configDir && line.includes(configDir)) selected.add(pid);
    }
  }
  return [...selected];
}

export function terminateTrackedGoalPlus(
  pidFile: string,
  configDir: string,
  currentPid = process.pid,
): number[] {
  const tracked = new Set<number>();
  try {
    const value = fs.readFileSync(pidFile, 'utf8').trim();
    const pid = Number(value);
    if (Number.isInteger(pid) && pid > 0) tracked.add(pid);
  } catch {
    // The wrapper may not have started during an early failure.
  }

  const selected = selectGoalPlusPids(processLines(), tracked, configDir, currentPid);
  const terminated: number[] = [];
  for (const pid of selected) {
    try {
      process.kill(pid, 'SIGTERM');
      terminated.push(pid);
    } catch {
      // The process already exited or belongs to another namespace.
    }
  }

  try {
    fs.rmSync(pidFile, { force: true });
  } catch {
    // Best effort cleanup.
  }
  return terminated;
}

