import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { cloneFlow } from '../src/clone.js';
import { initGroup } from '../src/init-group.js';

function writeJson(file: string, value: unknown): void {
  fs.mkdirSync(path.dirname(file), { recursive: true });
  fs.writeFileSync(file, `${JSON.stringify(value, null, 2)}\n`);
}

function makeCloneSource(root: string): void {
  const app = path.join(root, 'apps', 'agentoffice');
  writeJson(path.join(root, 'setting.json'), { applications: {}, providers: [] });
  writeJson(path.join(app, 'flows', 'f-1', 'flow.json'), {
    id: 'f-1',
    name: 'source flow',
    goal: 'goal',
    status: 'active',
    memberIds: ['primary', 'sub'],
    projectTeam: { primaryStaffId: 'primary' },
  });
  for (const staffId of ['primary', 'sub']) {
    writeJson(path.join(app, 'staffs', staffId, 'staff.json'), { name: staffId });
    writeJson(path.join(app, 'staffs', staffId, 'protected', 'metadata.json'), {});
    writeJson(path.join(app, 'staffs', staffId, 'protected', 'permission.json'), {
      directories: [],
      network_access: true,
    });
    fs.mkdirSync(path.join(app, 'staffs', staffId, 'workspace', 'flows', 'stale'), {
      recursive: true,
    });
    fs.writeFileSync(
      path.join(app, 'staffs', staffId, 'workspace', 'MEMORY.md'),
      `memory for ${staffId}`,
    );
  }
  fs.writeFileSync(path.join(app, 'flows', 'f-1', 'messages.jsonl'), 'old history');
}

test('clone cleans history and preserves the source', () => {
  const root = fs.mkdtempSync(path.join(os.tmpdir(), 'group-hub-clone-'));
  makeCloneSource(root);
  const out = path.join(root, 'out');
  const manifest = cloneFlow({
    sourceConfig: root,
    flowId: 'f-1',
    out,
  });

  assert.notEqual(manifest.runFlowId, 'f-1');
  assert.equal(
    fs.existsSync(
      path.join(out, 'apps', 'agentoffice', 'flows', manifest.runFlowId, 'messages.jsonl'),
    ),
    false,
  );
  assert.equal(
    fs.readFileSync(path.join(root, 'apps', 'agentoffice', 'flows', 'f-1', 'messages.jsonl'), 'utf8'),
    'old history',
  );
});

test('clone memory keep preserves primary and sub memory and removes stale worktrees', () => {
  const root = fs.mkdtempSync(path.join(os.tmpdir(), 'group-hub-clone-keep-'));
  makeCloneSource(root);
  const out = path.join(root, 'out');
  const manifest = cloneFlow({
    sourceConfig: root,
    flowId: 'f-1',
    out,
    memory: 'keep',
  });

  for (const staffId of ['primary', 'sub']) {
    const staffDir = path.join(out, 'apps', 'agentoffice', 'staffs', staffId);
    assert.equal(fs.readFileSync(path.join(staffDir, 'workspace', 'MEMORY.md'), 'utf8'), `memory for ${staffId}`);
    assert.equal(fs.existsSync(path.join(staffDir, 'workspace', 'flows')), false);
  }
  assert.equal(manifest.memoryPolicy, 'keep');
});

test('clone memory reset removes primary and sub memory', () => {
  const root = fs.mkdtempSync(path.join(os.tmpdir(), 'group-hub-clone-reset-'));
  makeCloneSource(root);
  const out = path.join(root, 'out');
  const manifest = cloneFlow({
    sourceConfig: root,
    flowId: 'f-1',
    out,
    memory: 'reset',
  });

  for (const staffId of ['primary', 'sub']) {
    assert.equal(
      fs.existsSync(path.join(out, 'apps', 'agentoffice', 'staffs', staffId, 'workspace', 'MEMORY.md')),
      false,
    );
  }
  assert.equal(manifest.memoryPolicy, 'reset');
});

test('init honors vendor, skills, and explicit permissions', () => {
  const root = fs.mkdtempSync(path.join(os.tmpdir(), 'group-hub-init-'));
  writeJson(path.join(root, 'setting.json'), { applications: {}, providers: [] });
  fs.mkdirSync(path.join(root, 'skills', 'reviewer'), { recursive: true });
  fs.writeFileSync(path.join(root, 'skills', 'reviewer', 'SKILL.md'), '# review');
  const spec = path.join(root, 'team.json');
  writeJson(path.join(spec), {
    name: 'team',
    goal: 'goal',
    members: [
      {
        name: 'Main',
        role: 'primary',
        vendor_name: 'Example Vendor',
        skills: ['reviewer'],
        permissions: { read: ['docs'], readwrite: ['scratch'] },
      },
      { name: 'Sub', role: 'sub' },
    ],
  });
  const out = path.join(root, 'out');
  const manifest = initGroup({ sourceConfig: root, spec, out });
  const main = path.join(out, 'apps', 'agentoffice', 'staffs', manifest.staffIdMap.Main);
  const staff = JSON.parse(fs.readFileSync(path.join(main, 'staff.json'), 'utf8'));
  const permission = JSON.parse(
    fs.readFileSync(path.join(main, 'protected', 'permission.json'), 'utf8'),
  );

  assert.equal(staff.vendor_name, 'Example Vendor');
  assert.equal(
    fs.readFileSync(path.join(main, 'agent', 'skills', 'reviewer', 'SKILL.md'), 'utf8'),
    '# review',
  );
  assert.deepEqual(
    permission.directories.slice(1),
    [
      { path: path.join(root, 'docs'), access: 'read' },
      { path: path.join(root, 'scratch'), access: 'readwrite' },
    ],
  );
});
