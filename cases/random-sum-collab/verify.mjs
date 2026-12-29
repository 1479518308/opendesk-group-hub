import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';

function taskBy(tasks, pattern) {
  return tasks.find((task) => new RegExp(pattern, 'i').test(`${task.task_id} ${task.title}`));
}

function fieldValue(value, key) {
  if (value && typeof value === 'object') {
    const direct = value[key] ?? value.fields?.[key];
    if (Number.isInteger(direct)) return direct;
    if (typeof direct === 'string' && /^\d+$/.test(direct)) return Number(direct);
  }
  const text = typeof value === 'string' ? value : JSON.stringify(value);
  const match = text.match(new RegExp(`\\b${key}\\b\\s*[=:]\\s*(\\d+)`));
  return match ? Number(match[1]) : undefined;
}

function hasField(text, key, expected) {
  return new RegExp(`\\b${key}\\b\\s*[=:]\\s*${expected}\\b`).test(text);
}

function evidenceFor(evidence, task) {
  return evidence.find(
    (entry) => entry.task_id === task.task_id && entry.author === task.assignee,
  );
}

export function verifyTrajectory(trajectory) {
  if (!['delivered', 'completed'].includes(trajectory.status)) {
    throw new Error(`status=${trajectory.status}`);
  }

  const batches = Array.isArray(trajectory.readingState?.batches)
    ? trajectory.readingState.batches
    : [];
  if (batches.some((batch) => batch.retryFailure || batch.retryBatchId)) {
    throw new Error('retry failure present');
  }

  const shared = trajectory.sharedPlane ?? {};
  const tasks = Object.values(shared.tasks ?? {});
  const ta = taskBy(tasks, 'random-a|number.?a');
  const tb = taskBy(tasks, 'random-b|number.?b');
  const tc = taskBy(tasks, 'sum|汇总');
  if (!ta || !tb || !tc) throw new Error('missing A/B/C tasks');

  if (![ta, tb, tc].every((task) => ['done', 'accepted', 'completed'].includes(task.status))) {
    throw new Error('contributor task incomplete');
  }

  const primary = trajectory.flow?.projectTeam?.primaryStaffId;
  if (
    new Set([ta.assignee, tb.assignee, tc.assignee]).size !== 3 ||
    [ta, tb, tc].some((task) => task.assignee === primary)
  ) {
    throw new Error('contributors are not distinct from Main');
  }
  if (
    !(tc.depends_on ?? []).includes(ta.task_id) ||
    !(tc.depends_on ?? []).includes(tb.task_id)
  ) {
    throw new Error('C dependencies do not reference A and B');
  }
  if (ta.updated_at && tc.created_at && tc.created_at < ta.updated_at) {
    throw new Error('C started before A evidence settled');
  }
  if (tb.updated_at && tc.created_at && tc.created_at < tb.updated_at) {
    throw new Error('C started before B evidence settled');
  }

  const evidence = Array.isArray(shared.evidence) ? shared.evidence : [];
  const evidenceA = evidenceFor(evidence, ta);
  const evidenceB = evidenceFor(evidence, tb);
  const evidenceC = evidenceFor(evidence, tc);
  if (!evidenceA || !evidenceB || !evidenceC) {
    throw new Error('missing per-author evidence');
  }

  const numberA = fieldValue(evidenceA, 'number_a');
  const numberB = fieldValue(evidenceB, 'number_b');
  if (!Number.isInteger(numberA) || numberA < 100 || numberA > 999) {
    throw new Error('Agent-A number_a is invalid');
  }
  if (!Number.isInteger(numberB) || numberB < 100 || numberB > 999) {
    throw new Error('Agent-B number_b is invalid');
  }

  const sum = numberA + numberB;
  if (
    fieldValue(evidenceC, 'number_a') !== numberA ||
    fieldValue(evidenceC, 'number_b') !== numberB ||
    fieldValue(evidenceC, 'sum') !== sum
  ) {
    throw new Error('Agent-C evidence does not contain the exact inputs and sum');
  }

  const primaryText = trajectory.messages
    ?.filter((message) => message.sender?.id === primary)
    .map((message) =>
      (message.content ?? []).map((content) => content.text ?? '').join(' '),
    )
    .join('\n') ?? '';
  if (
    !hasField(primaryText, 'number_a', numberA) ||
    !hasField(primaryText, 'number_b', numberB) ||
    (!hasField(primaryText, 'sum', sum) &&
      !new RegExp(
        `\\bsum\\b\\s*=\\s*${numberA}\\s*\\+\\s*${numberB}\\s*=\\s*${sum}\\b`,
      ).test(primaryText))
  ) {
    throw new Error('Main staff messages do not contain the exact result');
  }

  const usage = Object.values(trajectory.staffUsage ?? {});
  if (usage.length < 4 || usage.some((entry) => Number(entry?.request_count ?? 0) <= 0)) {
    throw new Error('non-zero usage missing for all staff');
  }

  return {
    status: trajectory.status,
    number_a: numberA,
    number_b: numberB,
    sum,
    projectId: trajectory.projectId,
    durationMs: trajectory.durationMs,
    usage: trajectory.staffUsage,
  };
}

const file =
  process.argv[2] ?? path.join(os.tmpdir(), 'opendesk-group-hub-e2e-proof', 'trajectory.json');
const trajectory = JSON.parse(fs.readFileSync(file, 'utf8'));
console.log(JSON.stringify(verifyTrajectory(trajectory), null, 2));
