import fs from 'node:fs';
import path from 'node:path';
import { randomUUID } from 'node:crypto';
import type { CloneManifest, TeamMemberSpec, TeamSpec } from './types.js';
import { sanitizeSetting } from './sanitize.js';

function writeJson(file: string, value: unknown): void {
  fs.mkdirSync(path.dirname(file), { recursive: true });
  fs.writeFileSync(file, `${JSON.stringify(value, null, 2)}\n`);
}

function copyIfExists(source: string, target: string): boolean {
  if (!fs.existsSync(source)) return false;
  fs.mkdirSync(path.dirname(target), { recursive: true });
  fs.cpSync(source, target, { recursive: true });
  return true;
}

function copyDeclaredSkills(
  sourceRoot: string,
  member: TeamMemberSpec,
  agentDir: string,
): void {
  for (const declared of member.skills ?? []) {
    const source = path.isAbsolute(declared)
      ? declared
      : path.join(sourceRoot, 'skills', declared);
    const fallback = path.join(sourceRoot, 'apps', 'agentoffice', 'skills', declared);
    const sourceDir = fs.existsSync(source) ? source : fallback;
    if (!fs.existsSync(sourceDir)) {
      throw new Error(`skill directory not found: ${declared}`);
    }
    const target = path.join(agentDir, 'skills', path.basename(declared));
    copyIfExists(sourceDir, target);
  }
}

function permissionDirectories(
  sourceRoot: string,
  workspace: string,
  member: TeamMemberSpec,
): Array<{ path: string; access: 'read' | 'readwrite' }> {
  const result: Array<{ path: string; access: 'read' | 'readwrite' }> = [
    {
      path: workspace,
      access: member.role === 'primary' ? 'read' : 'readwrite',
    },
  ];

  for (const directory of member.permissions?.read ?? []) {
    result.push({
      path: path.resolve(sourceRoot, directory),
      access: 'read',
    });
  }
  for (const directory of member.permissions?.readwrite ?? []) {
    result.push({
      path: path.resolve(sourceRoot, directory),
      access: 'readwrite',
    });
  }
  return result;
}

function createStaff(
  sourceRoot: string,
  appRoot: string,
  member: TeamMemberSpec,
  id: string,
  workspace: string,
): void {
  const directory = path.join(appRoot, 'staffs', id);
  const agentDirectory = path.join(directory, 'agent');
  const vendorName = member.vendor_name ?? 'OpenDesk';

  writeJson(path.join(directory, 'staff.json'), {
    name: member.name,
    vendor_name: vendorName,
    title: member.title ?? member.name,
    specialties: [],
    trigger_interval: 'never',
  });
  writeJson(path.join(directory, 'protected', 'permission.json'), {
    directories: permissionDirectories(sourceRoot, workspace, member),
    network_access: true,
  });
  writeJson(path.join(directory, 'protected', 'metadata.json'), {
    id,
    hired_at: new Date().toISOString(),
    last_triggered_at: new Date().toISOString(),
    enabled: true,
    local_service: { enabled: false },
    usage_summary: {
      input_tokens: 0,
      output_tokens: 0,
      cache_read_input_tokens: 0,
      request_count: 0,
    },
  });
  writeJson(path.join(directory, 'protected', 'tasks.json'), []);
  fs.mkdirSync(path.join(directory, 'protected'), { recursive: true });
  fs.writeFileSync(path.join(directory, 'protected', 'messages.jsonl'), '');

  fs.mkdirSync(agentDirectory, { recursive: true });
  if (member.agents_md) {
    fs.writeFileSync(path.join(agentDirectory, 'agents.md'), `${member.agents_md}\n`);
  } else {
    fs.writeFileSync(
      path.join(agentDirectory, 'agents.md'),
      `You are ${member.name}. Follow your role in the project.\n`,
    );
  }
  copyDeclaredSkills(sourceRoot, member, agentDirectory);
}

export function initGroup(options: {
  sourceConfig: string;
  spec: string;
  out: string;
  workspace?: string;
  model?: string;
}): CloneManifest {
  const source = path.resolve(options.sourceConfig);
  const spec = JSON.parse(fs.readFileSync(options.spec, 'utf8')) as TeamSpec;
  if (
    !spec.members?.length ||
    !spec.members.some((member) => member.role === 'primary') ||
    !spec.members.some((member) => member.role === 'sub')
  ) {
    throw new Error('team spec requires a primary and a sub member');
  }

  const out = path.resolve(options.out);
  fs.rmSync(out, { recursive: true, force: true });
  const workspace = path.resolve(options.workspace ?? path.join(out, 'workspace'));
  fs.mkdirSync(workspace, { recursive: true });

  const setting = JSON.parse(fs.readFileSync(path.join(source, 'setting.json'), 'utf8'));
  writeJson(path.join(out, 'setting.json'), sanitizeSetting(setting, options.model));

  const ids = spec.members.map(() => randomUUID());
  const primaryIndex = spec.members.findIndex((member) => member.role === 'primary');
  const flowId = randomUUID();
  const appRoot = path.join(out, 'apps', 'agentoffice');
  const now = new Date().toISOString();
  const flow = {
    schemaVersion: 1,
    id: flowId,
    revision: 1,
    name: spec.name,
    goal: spec.goal,
    status: 'active',
    memberIds: ids,
    projectTeam: { primaryStaffId: ids[primaryIndex] },
    createdAt: now,
    updatedAt: now,
  };

  const flowRoot = path.join(appRoot, 'flows', flowId);
  writeJson(path.join(flowRoot, 'flow.json'), flow);
  writeJson(path.join(flowRoot, 'reading.json'), {
    schemaVersion: 1,
    flowId,
    deleting: false,
    members: {},
    batches: [],
  });
  writeJson(path.join(flowRoot, 'projects.json'), { projects: [] });
  writeJson(path.join(flowRoot, 'message-sequences.json'), {
    schemaVersion: 1,
    highWater: 0,
    sequences: {},
  });
  writeJson(path.join(flowRoot, 'tasks.json'), []);

  const staffIdMap: Record<string, string> = {};
  spec.members.forEach((member, index) => {
    const id = ids[index];
    staffIdMap[member.name] = id;
    createStaff(source, appRoot, member, id, workspace);
  });

  const manifest: CloneManifest = {
    runFlowId: flowId,
    staffIdMap,
    workspace,
    memoryPolicy: 'reset',
    createdAt: now,
  };
  writeJson(path.join(out, 'clone-manifest.json'), manifest);
  return manifest;
}
