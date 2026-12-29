import test from 'node:test';
import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';

function makeTrajectory(overrides: Record<string, unknown> = {}): Record<string, unknown> {
  return {
    status: 'completed',
    projectId: 'project',
    durationMs: 1,
    flow: { projectTeam: { primaryStaffId: 'main' } },
    messages: [
      {
        sender: { type: 'staff', id: 'main' },
        content: [{ text: 'Final number_a=111 number_b=222 sum=333' }],
      },
    ],
    readingState: { batches: [] },
    sharedPlane: {
      tasks: {
        a: {
          task_id: 'a',
          title: 'random-a',
          assignee: 'a',
          status: 'done',
          updated_at: '2026-01-01T00:00:01Z',
        },
        b: {
          task_id: 'b',
          title: 'random-b',
          assignee: 'b',
          status: 'done',
          updated_at: '2026-01-01T00:00:02Z',
        },
        c: {
          task_id: 'c',
          title: 'sum',
          assignee: 'c',
          status: 'done',
          depends_on: ['a', 'b'],
          created_at: '2026-01-01T00:00:03Z',
        },
      },
      evidence: [
        { task_id: 'a', author: 'a', fields: { number_a: 111 } },
        { task_id: 'b', author: 'b', fields: { number_b: 222 } },
        {
          task_id: 'c',
          author: 'c',
          fields: { number_a: 111, number_b: 222, sum: 333 },
        },
      ],
    },
    staffUsage: {
      main: { request_count: 1 },
      a: { request_count: 1 },
      b: { request_count: 1 },
      c: { request_count: 1 },
    },
    ...overrides,
  };
}

function runVerifier(trajectory: Record<string, unknown>) {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'group-hub-verify-'));
  const file = path.join(dir, 'trajectory.json');
  fs.writeFileSync(file, `${JSON.stringify(trajectory)}\n`);
  return spawnSync(
    process.execPath,
    ['cases/random-sum-collab/verify.mjs', file],
    { encoding: 'utf8' },
  );
}

test('random-sum verifier accepts per-author evidence', () => {
  const result = runVerifier(makeTrajectory());
  assert.equal(result.status, 0, result.stderr);
  assert.match(result.stdout, /"sum": 333/);
});

test('random-sum verifier rejects a value found only in another author evidence', () => {
  const trajectory = makeTrajectory();
  const shared = trajectory.sharedPlane as any;
  shared.evidence[0].fields.number_a = undefined;
  shared.evidence[1].summary = 'number_a=111 number_b=222';
  const result = runVerifier(trajectory);
  assert.notEqual(result.status, 0);
  assert.match(result.stderr, /Agent-A number_a is invalid/);
});
