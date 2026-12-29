import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import {
  ensureGoalPlusWrapper,
  resolveGoalPlusBinary,
} from '../src/runtime/goal-plus-bin.js';
import {
  hasActiveReading,
  hasRetryFailure,
  isUntilSatisfied,
  selectGoalPlusPids,
  waitForStable,
} from '../src/runtime/lifecycle.js';

test('goal-plus wrapper resolves the current platform and supports an override', () => {
  const root = fs.mkdtempSync(path.join(os.tmpdir(), 'group-hub-goal-plus-'));
  const fakeBinary = path.join(root, 'fake-goal-plus-host');
  fs.writeFileSync(fakeBinary, '#!/bin/sh\nexit 0\n');
  const binary = resolveGoalPlusBinary(root, { OPENDESK_GOAL_PLUS_BIN: fakeBinary });
  assert.equal(binary, fakeBinary);

  const wrapper = ensureGoalPlusWrapper(root, path.join(root, 'bin'), {
    env: { OPENDESK_GOAL_PLUS_BIN: fakeBinary },
  });
  assert.ok(wrapper);
  const script = fs.readFileSync(wrapper, 'utf8');
  assert.match(script, /goal-plus-host|fake-goal-plus-host/);
  assert.equal(fs.statSync(wrapper).mode & 0o111, 0o111);
});

test('shared-plane URL bypasses local Goal Plus wrapper generation', () => {
  const root = fs.mkdtempSync(path.join(os.tmpdir(), 'group-hub-goal-plus-url-'));
  assert.equal(
    ensureGoalPlusWrapper(root, path.join(root, 'bin'), {
      sharedPlaneUrl: 'http://127.0.0.1:1234',
      env: {},
    }),
    undefined,
  );
  assert.equal(
    ensureGoalPlusWrapper(root, path.join(root, 'bin'), {
      env: { OPENDESK_SHARED_PLANE_URL: 'http://127.0.0.1:1234' },
    }),
    undefined,
  );
});

test('until semantics do not accept delivered for completed', () => {
  assert.equal(isUntilSatisfied('delivered', 'delivered'), true);
  assert.equal(isUntilSatisfied('delivered', 'completed'), true);
  assert.equal(isUntilSatisfied('completed', 'delivered'), false);
  assert.equal(isUntilSatisfied('completed', 'completed'), true);
});

test('reading health detects retries and active members', () => {
  assert.equal(hasRetryFailure({ members: [{ retryBatchId: 'batch' }] }), true);
  assert.equal(hasRetryFailure({ members: [{ retryFailure: 'failed' }] }), true);
  assert.equal(hasRetryFailure({ members: [{ activity: { state: 'working' } }] }), false);
  assert.equal(hasActiveReading({ members: [{ activity: { state: 'retrying' } }] }), true);
  assert.equal(hasActiveReading({ members: [{ activity: { state: 'idle' } }] }), false);
});

test('goal-plus cleanup selects tracked PIDs and config-scoped processes only', () => {
  const selected = selectGoalPlusPids(
    [
      '101 goal-plus-host --root /tmp/other-run',
      '102 /usr/local/bin/goal-plus-host --root /tmp/this-config',
      '103 unrelated-process --root /tmp/this-config',
      '104 /usr/local/bin/goal-plus-host --root /tmp/other-run',
      '105 /usr/local/bin/codex exec mention goal-plus-host /tmp/this-config',
    ],
    [104],
    '/tmp/this-config',
    999,
  );
  assert.deepEqual(selected.sort((a, b) => a - b), [102, 104]);
});

test('stable lifecycle waits fail when the value never stabilizes', async () => {
  await assert.rejects(
    waitForStable(async () => Date.now(), () => false, 5, 1),
    /timed out waiting for a stable value/,
  );
});
