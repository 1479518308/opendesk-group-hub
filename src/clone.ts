import fs from 'node:fs';
import path from 'node:path';
import { randomUUID } from 'node:crypto';
import type { CloneManifest, MemoryPolicy } from './types.js';
import {
  cleanTree,
  disableStaffLocalServices,
  removeMetadataChatTaskId,
  sanitizeSetting,
} from './sanitize.js';

export function agentOfficeRoot(configDir: string): string {
  const direct = path.join(configDir, 'apps', 'agentoffice');
  return fs.existsSync(direct) ? direct : configDir;
}

function readJson(file: string, fallback: any = undefined): any {
  try {
    return JSON.parse(fs.readFileSync(file, 'utf8'));
  } catch {
    return fallback;
  }
}

function writeJson(file: string, value: unknown): void {
  fs.mkdirSync(path.dirname(file), { recursive: true });
  fs.writeFileSync(file, `${JSON.stringify(value, null, 2)}\n`);
}

function copyDir(source: string, target: string): void {
  fs.mkdirSync(path.dirname(target), { recursive: true });
  fs.cpSync(source, target, { recursive: true, force: true });
}

function cleanFlow(flowDir: string): void {
  cleanTree(flowDir, [
    'reading.json',
    'projects.json',
    'messages.jsonl',
    'message-sequences.json',
    'tasks.json',
    '.gp',
    'resources/project',
  ]);

  const flow = readJson(path.join(flowDir, 'flow.json')) ?? {};
  writeJson(path.join(flowDir, 'reading.json'), {
    schemaVersion: 1,
    flowId: flow.id,
    deleting: false,
    members: {},
    batches: [],
  });
  writeJson(path.join(flowDir, 'projects.json'), { projects: [] });
  writeJson(path.join(flowDir, 'message-sequences.json'), {
    schemaVersion: 1,
    highWater: 0,
    sequences: {},
  });
  writeJson(path.join(flowDir, 'tasks.json'), []);
}

function cleanStaff(
  staffDir: string,
  workspace: string,
  access: 'read' | 'readwrite',
  memoryPolicy: MemoryPolicy,
): void {
  const staff = readJson(path.join(staffDir, 'staff.json'), {});
  writeJson(path.join(staffDir, 'staff.json'), disableStaffLocalServices(staff));
  cleanTree(staffDir, [
    'protected/tasks.json',
    'protected/messages.jsonl',
    'workspace/flows',
  ]);

  const metadataPath = path.join(staffDir, 'protected/metadata.json');
  const metadata = removeMetadataChatTaskId(readJson(metadataPath, {}));
  metadata.local_service = { ...(metadata.local_service ?? {}), enabled: false };
  writeJson(metadataPath, metadata);

  if (memoryPolicy === 'reset') {
    try {
      fs.rmSync(path.join(staffDir, 'workspace', 'MEMORY.md'), { force: true });
    } catch {
      // The memory file is optional.
    }
  }

  const permissionPath = path.join(staffDir, 'protected/permission.json');
  const permission = readJson(permissionPath, {
    directories: [],
    network_access: true,
  });
  permission.directories = [
    ...(permission.directories ?? []).filter((entry: any) => entry.path !== workspace),
    { path: workspace, access },
  ];
  writeJson(permissionPath, permission);
}

export function cloneFlow(options: {
  sourceConfig: string;
  flowId: string;
  out: string;
  workspace?: string;
  model?: string;
  memory?: MemoryPolicy;
  preserveFlowId?: boolean;
}): CloneManifest {
  const sourceRoot = path.resolve(options.sourceConfig);
  const sourceApp = agentOfficeRoot(sourceRoot);
  const sourceFlowDir = path.join(sourceApp, 'flows', options.flowId);
  const sourceFlow = readJson(path.join(sourceFlowDir, 'flow.json'));
  if (!sourceFlow) throw new Error(`Flow not found: ${options.flowId}`);

  const out = path.resolve(options.out);
  fs.rmSync(out, { recursive: true, force: true });
  fs.mkdirSync(path.join(out, 'apps', 'agentoffice'), { recursive: true });

  const sourceSetting = readJson(path.join(sourceRoot, 'setting.json'));
  if (!sourceSetting) throw new Error(`setting.json not found in ${sourceRoot}`);
  writeJson(path.join(out, 'setting.json'), sanitizeSetting(sourceSetting, options.model));

  const runFlowId = options.preserveFlowId ? options.flowId : randomUUID();
  const flow = {
    ...sourceFlow,
    id: runFlowId,
    revision: 1,
    status: 'active',
    projectStatus: undefined,
    createdAt: new Date().toISOString(),
    updatedAt: new Date().toISOString(),
  };
  delete flow.projectStatus;

  const flowDir = path.join(out, 'apps/agentoffice/flows', runFlowId);
  fs.mkdirSync(flowDir, { recursive: true });
  writeJson(path.join(flowDir, 'flow.json'), flow);
  cleanFlow(flowDir);

  const staffIdMap: Record<string, string> = {};
  const workspace = path.resolve(options.workspace ?? path.join(out, 'workspace'));
  fs.mkdirSync(workspace, { recursive: true });
  const memoryPolicy = options.memory ?? 'reset';

  for (const staffId of sourceFlow.memberIds ?? []) {
    const sourceStaff = path.join(sourceApp, 'staffs', staffId);
    if (!fs.existsSync(sourceStaff)) throw new Error(`Referenced staff not found: ${staffId}`);

    const targetStaff = path.join(out, 'apps/agentoffice/staffs', staffId);
    copyDir(sourceStaff, targetStaff);
    const role = sourceFlow.projectTeam?.primaryStaffId === staffId ? 'read' : 'readwrite';
    cleanStaff(targetStaff, workspace, role, memoryPolicy);
    staffIdMap[staffId] = staffId;
  }

  flow.memberIds = Object.values(staffIdMap);
  if (flow.projectTeam) {
    flow.projectTeam = {
      ...flow.projectTeam,
      primaryStaffId: staffIdMap[flow.projectTeam.primaryStaffId],
    };
  }
  writeJson(path.join(flowDir, 'flow.json'), flow);

  const manifest: CloneManifest = {
    sourceFlowId: options.flowId,
    runFlowId,
    staffIdMap,
    workspace,
    memoryPolicy,
    createdAt: new Date().toISOString(),
  };
  writeJson(path.join(out, 'clone-manifest.json'), manifest);
  return manifest;
}
