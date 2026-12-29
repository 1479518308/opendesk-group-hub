// Live TypeScript worker entrypoint. The source root is supplied by the parent runner.
const root = process.env.GROUP_HUB_OPENDESK;
if (!root) throw new Error('GROUP_HUB_OPENDESK is required');

const toUrl = (relative: string): string =>
  new URL(relative, `file://${root.replace(/\\/g, '/')}/`).href;

const { setPlatform } = await import(toUrl('src/platforms/base.ts'));
const { WorkerPlatform } = await import(toUrl('src/platforms/worker.ts'));
const { initializeAppWorkers } = await import(
  toUrl('src/main/applications/worker.ts'),
);
const { initAgentGateHook } = await import(
  toUrl('src/main/applications/agentgate/hook.ts'),
);
const { initializeHarnesses } = await import(
  toUrl('src/main/aikernel/harnesses/index.ts'),
);

setPlatform(new WorkerPlatform());
initAgentGateHook();
initializeHarnesses();
initializeAppWorkers();
