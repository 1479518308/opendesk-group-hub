import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import {
  dependencyOrderingRespected,
  inspectRun,
  noRetryBatchFailures,
} from '../src/inspect.js';

function writeTrajectory(value: unknown): string {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'group-hub-inspect-'));
  fs.writeFileSync(path.join(dir, 'trajectory.json'), `${JSON.stringify(value)}\n`);
  return dir;
}

test('inspect is generic and supports a configurable contributor threshold', () => {
  const dir = writeTrajectory({
    status: 'delivered',
    flowId: 'flow',
    projectId: 'project',
    durationMs: 2,
    flow: { projectTeam: { primaryStaffId: 'lead' } },
    messages: [{ content: [{ text: 'finished' }] }],
    readingState: { batches: [] },
    sharedPlane: {
      evidence: [{ task_id: 'implementation' }],
      tasks: {
        implementation: {
          task_id: 'implementation',
          title: 'Implement API',
          assignee: 'engineer',
          status: 'accepted',
        },
        review: {
          task_id: 'review',
          title: 'Review API',
          assignee: 'reviewer',
          status: 'completed',
          depends_on: ['implementation'],
        },
      },
    },
    staffUsage: {},
  });

  const report = inspectRun(dir, true, 2);
  assert.equal(report.checks.distinctAssignees, true);
  assert.equal(report.checks.dependencyOrderingRespected, true);
});

test('inspect rejects missing and cyclic dependencies', () => {
  assert.equal(
    dependencyOrderingRespected([
      { task_id: 'a', status: 'done', depends_on: ['missing'] },
    ]),
    false,
  );
  assert.equal(
    dependencyOrderingRespected([
      { task_id: 'a', status: 'done', depends_on: ['b'] },
      { task_id: 'b', status: 'done', depends_on: ['a'] },
    ]),
    false,
  );
  assert.equal(
    dependencyOrderingRespected([
      { task_id: 'a', status: 'done', depends_on: 'b' },
    ]),
    false,
  );
});

test('retry text in chat does not create a structural batch failure', () => {
  assert.equal(noRetryBatchFailures({ batches: [] }), true);
  assert.equal(
    noRetryBatchFailures({ batches: [{ note: 'retryFailure is only quoted text' }] }),
    true,
  );
  assert.equal(
    noRetryBatchFailures({ batches: [{ retryBatchId: 'batch-1' }] }),
    false,
  );
});
