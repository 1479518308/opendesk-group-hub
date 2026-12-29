import path from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';
import { randomUUID } from 'node:crypto';
import { ensureGoalPlusWrapper } from './goal-plus-bin.js';
import { exportTrajectory } from '../trajectory.js';
import {
  hasActiveReading,
  hasRetryFailure,
  isUntilSatisfied,
  terminateTrackedGoalPlus,
  waitForStable,
} from './lifecycle.js';
import { startWebWatch } from './web-watch.js';

const OPEN_DESK = path.resolve(process.env.GROUP_HUB_OPENDESK ?? '');
const CONFIG_DIR = path.resolve(process.env.GROUP_HUB_CONFIG_DIR ?? '');
const FLOW_ID = process.env.GROUP_HUB_FLOW_ID ?? '';
const WORKSPACE = path.resolve(process.env.GROUP_HUB_WORKSPACE ?? '');
const OUT = path.resolve(process.env.GROUP_HUB_OUT ?? '');
const PROMPT = process.env.GROUP_HUB_PROMPT ?? '';
const OBJECTIVE = process.env.GROUP_HUB_OBJECTIVE || PROMPT.slice(0, 1_000);
const MODE = (process.env.GROUP_HUB_MODE ?? 'explicit') as 'explicit' | 'supervisor';
const UNTIL = process.env.GROUP_HUB_UNTIL ?? 'delivered';
const TIMEOUT = Number(process.env.GROUP_HUB_TIMEOUT ?? 1_800) * 1_000;
const IDLE_TIMEOUT = Number(process.env.GROUP_HUB_IDLE_TIMEOUT ?? 0) * 1_000;
const SHARED_PLANE_URL = process.env.GROUP_HUB_SHARED_PLANE_URL ?? '';
const startedAt = new Date().toISOString();

let runtime: any;
let app: any;
let projectId: string | undefined;
let status = 'failed';
let goalPlusPidFile = '';

function assertReadingHealthy(reading: any): void {
  if (hasRetryFailure(reading)) {
    throw new Error('retry batch failure detected');
  }
}

function projectRevision(projectView: any): number | string | null {
  return projectView?.progress?.revision ?? null;
}

function settleSnapshotKey(snapshot: any): string {
  return JSON.stringify({
    revision: projectRevision(snapshot.projectView),
    status: snapshot.projectView?.progress?.status,
    members: (snapshot.reading?.members ?? []).map((member: any) => ({
      staffId: member.staffId,
      activity: member.activity?.state,
      retryBatchId: member.retryBatchId,
      retryFailure: member.retryFailure,
    })),
  });
}

async function readSnapshot(): Promise<any> {
  const reading = await app.getFlowReadingView(FLOW_ID);
  assertReadingHealthy(reading);
  const flow = await app.getFlow(FLOW_ID);
  const projectView = await app
    .getFlowProjectView(FLOW_ID, undefined, projectId)
    .catch(() => undefined);
  projectId ||= projectView?.selectedProjectId ?? projectView?.currentProjectId;
  return { flow, reading, projectView };
}

async function settleDelivery(deadline: number): Promise<void> {
  const remaining = Math.max(1, deadline - Date.now());
  await waitForStable(
    async () => {
      const snapshot = await readSnapshot();
      if (hasRetryFailure(snapshot.reading)) {
        throw new Error('retry batch failure detected');
      }
      return {
        snapshot,
        healthy: !hasActiveReading(snapshot.reading),
      };
    },
    (previous, next) =>
      previous.healthy &&
      next.healthy &&
      projectRevision(previous.snapshot.projectView) ===
        projectRevision(next.snapshot.projectView) &&
      settleSnapshotKey(previous.snapshot) === settleSnapshotKey(next.snapshot),
    remaining,
    1_000,
    2,
  );
}

async function main(): Promise<void> {
  const wrapper = ensureGoalPlusWrapper(OPEN_DESK, path.join(OUT, '.bin'), {
    sharedPlaneUrl: SHARED_PLANE_URL,
  });
  if (wrapper) {
    process.env.PATH = `${path.dirname(wrapper)}:${process.env.PATH ?? ''}`;
    goalPlusPidFile = `${wrapper}.pid`;
  }
  if (SHARED_PLANE_URL) {
    process.env.OPENDESK_SHARED_PLANE_URL = SHARED_PLANE_URL;
  }

  const setting = await import(
    pathToFileURL(path.join(OPEN_DESK, 'src/main/utils/setting.ts')).href,
  );
  setting.setCustomOpendeskDirectory(CONFIG_DIR);
  const workerPath = fileURLToPath(new URL('./worker-entry.ts', import.meta.url));
  const registry = await import(
    pathToFileURL(path.join(OPEN_DESK, 'src/main/applications/registry.ts')).href,
  );

  if (process.env.GROUP_HUB_WATCH === '1') {
    const webHandle = await startWebWatch({
      opendeskPath: OPEN_DESK,
      configDir: CONFIG_DIR,
      workspace: WORKSPACE,
      workerPath,
    });
    runtime = { shutdown: () => webHandle.close() };
    process.stdout.write(`web-watch: ${webHandle.url}\n`);
  } else {
    const platformMod = await import(
      pathToFileURL(path.join(OPEN_DESK, 'src/platforms/base.ts')).href,
    );
    const cliMod = await import(
      pathToFileURL(path.join(OPEN_DESK, 'src/platforms/cli.ts')).href,
    );
    class GroupHubCliPlatform extends cliMod.CliPlatform {
      getWorkerPath(): string {
        return workerPath;
      }
    }
    const platform = new GroupHubCliPlatform();
    platform.setWorkspace(WORKSPACE);
    platformMod.setPlatform(platform);
    const runtimeMod = await import(
      pathToFileURL(path.join(OPEN_DESK, 'src/main/runtime/index.ts')).href,
    );
    runtime = runtimeMod.createKernelRuntime({
      getWorkspace: () => WORKSPACE,
      getPermissionPromptProvider: () => ({
        prompt: async () => ({ decision: 'allow', rememberScope: 'none' }),
      }),
    });
    runtime.prepareCore();
    runtime.initState();
    await runtime.initPluginsAndHooks();
    await runtime.startWorkerAndAgents({ workspace: WORKSPACE });
    await registry.ApplicationRegistry.ensureFullyLoaded();
  }

  app = registry.ApplicationRegistry.getApplication('agentoffice');
  await app.ensureLoaded?.();
  const flow = await app.getFlow(FLOW_ID);
  const primary = flow.projectTeam?.primaryStaffId;
  const subs = flow.members
    .filter((member: any) =>
      member.staffId !== primary && member.enabled !== false && !member.missing,
    )
    .map((member: any) => member.staffId);
  if (!primary || subs.length < 1) throw new Error('flow has no valid project team');

  const clientRequestId = randomUUID();
  if (MODE === 'explicit') {
    const started = await app.startSupervisorFlowProject({
      flowId: FLOW_ID,
      staffId: primary,
      objective: OBJECTIVE,
      subStaffIds: subs,
      triggeredByMessageId: clientRequestId,
    });
    projectId = started.projectId;
    await app.sendFlowMessage(FLOW_ID, {
      clientRequestId,
      text: PROMPT,
    });
  } else {
    await app.sendFlowMessage(FLOW_ID, {
      clientRequestId,
      text: PROMPT,
    });
    for (let attempt = 0; attempt < 30; attempt += 1) {
      const view = await app.getFlowProjectView(FLOW_ID).catch(() => undefined);
      if (view?.selectedProjectId ?? view?.currentProjectId) {
        projectId = view.selectedProjectId ?? view.currentProjectId;
        break;
      }
      await new Promise((resolve) => setTimeout(resolve, 1_000));
    }
  }

  const deadline = Date.now() + TIMEOUT;
  let lastActivityAt = Date.now();
  let previousKey = '';
  while (Date.now() < deadline) {
    const snapshot = await readSnapshot();
    const candidate =
      snapshot.flow.projectStatus ?? snapshot.projectView?.progress?.status;
    const key = settleSnapshotKey(snapshot);
    if (key !== previousKey) {
      previousKey = key;
      lastActivityAt = Date.now();
    }
    if (IDLE_TIMEOUT > 0 && Date.now() - lastActivityAt >= IDLE_TIMEOUT) {
      throw new Error(`idle timeout waiting for ${UNTIL}`);
    }

    if (isUntilSatisfied(UNTIL, candidate)) {
      status = candidate;
      break;
    }
    if (
      snapshot.projectView?.progress?.status === 'failed' ||
      snapshot.flow.status === 'paused' ||
      snapshot.flow.status === 'archived'
    ) {
      throw new Error(
        `project stopped: ${snapshot.projectView?.progress?.status ?? snapshot.flow.status}`,
      );
    }
    await new Promise((resolve) => setTimeout(resolve, 2_000));
  }

  if (status === 'failed') throw new Error(`timeout waiting for ${UNTIL}`);
  await settleDelivery(deadline);

  const finishedAt = new Date().toISOString();
  exportTrajectory({
    configDir: CONFIG_DIR,
    flowId: FLOW_ID,
    out: OUT,
    workspace: WORKSPACE,
    startedAt,
    finishedAt,
    status,
    projectId,
  });
}

try {
  await main();
} catch (error) {
  const failure = error instanceof Error ? error.stack ?? error.message : String(error);
  const finishedAt = new Date().toISOString();
  try {
    exportTrajectory({
      configDir: CONFIG_DIR,
      flowId: FLOW_ID,
      out: OUT,
      workspace: WORKSPACE,
      startedAt,
      finishedAt,
      status: 'failed',
      failure,
      projectId,
    });
  } catch {
    // Preserve the original runner failure.
  }
  process.stderr.write(`opendesk-group run failed: ${failure}\n`);
  process.exitCode = 1;
} finally {
  try {
    await Promise.race([
      runtime?.shutdown?.(),
      new Promise((resolve) => setTimeout(resolve, 5_000)),
    ]);
  } catch {
    // Runtime shutdown is best effort after trajectory export.
  }
  try {
    const { ApplicationRegistry } = await import(
      pathToFileURL(path.join(OPEN_DESK, 'src/main/applications/registry.ts')).href,
    );
    await ApplicationRegistry.globalWorker?.terminate();
  } catch {
    // The registry may not have initialized.
  }
  if (goalPlusPidFile) {
    terminateTrackedGoalPlus(goalPlusPidFile, CONFIG_DIR);
  }
  setTimeout(() => process.exit(process.exitCode ?? 0), 100).unref();
}
