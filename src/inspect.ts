import fs from 'node:fs';

const COMPLETED_STATUSES = new Set(['done', 'accepted', 'completed']);

type AnyRecord = Record<string, any>;

function readTrajectory(runDir: string): AnyRecord {
  return JSON.parse(fs.readFileSync(`${runDir}/trajectory.json`, 'utf8')) as AnyRecord;
}

function messageText(messages: any[]): string {
  return messages
    .map((message) =>
      (message.content ?? [])
        .map((content: any) => content.text ?? '')
        .join(' '),
    )
    .join('\n');
}

function taskValues(shared: AnyRecord, trajectory: AnyRecord): any[] {
  const candidates = [
    shared.tasks,
    shared.project?.tasks,
    trajectory.readingState?.tasks,
  ];
  const selected = candidates.find((candidate) => candidate !== undefined);
  if (Array.isArray(selected)) return selected;
  if (selected && typeof selected === 'object') return Object.values(selected);
  return [];
}

function normalizeTask(task: AnyRecord): AnyRecord {
  const id = task.task_id ?? task.id;
  const evidence = task.evidence ?? task.evidences;
  const evidenceCount = Array.isArray(evidence)
    ? evidence.length
    : undefined;
  return {
    task_id: id,
    title: task.title ?? task.name,
    assignee: task.assignee ?? task.assignee_id ?? task.staff_id,
    status: task.status,
    depends_on: task.depends_on ?? task.dependsOn ?? [],
    revision: task.task_revision ?? task.revision,
    evidence_count:
      evidenceCount ??
      (Array.isArray(task.sharedEvidence)
        ? task.sharedEvidence.length
        : undefined),
    updated_at: task.updated_at,
    created_at: task.created_at,
  };
}

export function dependencyOrderingRespected(tasks: AnyRecord[]): boolean {
  const byId = new Map<string, AnyRecord>();
  for (const task of tasks) {
    if (!task.task_id || byId.has(task.task_id)) return false;
    byId.set(task.task_id, task);
  }

  for (const task of tasks) {
    if (task.depends_on !== undefined && !Array.isArray(task.depends_on)) return false;
    const dependencies = Array.isArray(task.depends_on) ? task.depends_on : [];
    for (const dependency of dependencies) {
      const upstream = byId.get(dependency);
      if (!upstream || !COMPLETED_STATUSES.has(upstream.status)) return false;
    }
  }

  const visiting = new Set<string>();
  const visited = new Set<string>();
  const visit = (id: string): boolean => {
    if (visiting.has(id)) return false;
    if (visited.has(id)) return true;
    visiting.add(id);
    const task = byId.get(id);
    const dependencies = Array.isArray(task?.depends_on) ? task.depends_on : [];
    for (const dependency of dependencies) {
      if (!visit(dependency)) return false;
    }
    visiting.delete(id);
    visited.add(id);
    return true;
  };

  return [...byId.keys()].every((id) => visit(id));
}

export function noRetryBatchFailures(readingState: AnyRecord): boolean {
  const batches = Array.isArray(readingState?.batches) ? readingState.batches : [];
  return !batches.some((batch: AnyRecord) => batch.retryFailure || batch.retryBatchId);
}

export function inspectRun(
  runDir: string,
  assertCollab = false,
  minContributors = 1,
): AnyRecord {
  if (!Number.isInteger(minContributors) || minContributors < 0) {
    throw new Error('--min-contributors must be a non-negative integer');
  }

  const trajectory = readTrajectory(runDir);
  const messages = trajectory.messages ?? [];
  const shared = trajectory.sharedPlane ?? {};
  const sharedEvidence = Array.isArray(shared.evidence) ? shared.evidence : [];
  const tasks = taskValues(shared, trajectory).map((task) => {
    const normalized = normalizeTask(task);
    if (normalized.evidence_count === undefined && normalized.task_id) {
      normalized.evidence_count = sharedEvidence.filter(
        (entry: AnyRecord) => entry.task_id === normalized.task_id,
      ).length;
    }
    return normalized;
  });
  const primary = trajectory.flow?.projectTeam?.primaryStaffId;
  const contributorAssignees = new Set(
    tasks
      .filter((task) => task.assignee && task.assignee !== primary)
      .map((task) => task.assignee),
  );
  const finalArtifactPaths = shared.final_artifact_paths;
  const leadDidNotModifyFiles = Array.isArray(finalArtifactPaths)
    ? finalArtifactPaths.every(
        (file: string) => !primary || !file.startsWith(`${primary}/`),
      )
    : true;
  const report = {
    status: trajectory.status,
    durationMs: trajectory.durationMs,
    projectId: trajectory.projectId,
    flowId: trajectory.flowId,
    tasks,
    checks: {
      delivered: ['delivered', 'completed'].includes(trajectory.status),
      leadDidNotModifyFiles,
      distinctAssignees: contributorAssignees.size >= minContributors,
      dependencyOrderingRespected: dependencyOrderingRespected(tasks),
      noRetryBatchFailures: noRetryBatchFailures(trajectory.readingState),
      sharedPlaneEvidence: Array.isArray(shared.evidence) && shared.evidence.length > 0,
      finalReplyPresent: messageText(messages).trim().length > 0,
    },
    staffUsage: trajectory.staffUsage,
  };

  if (assertCollab && Object.values(report.checks).some((value) => value !== true)) {
    throw new Error(`collaboration assertions failed: ${JSON.stringify(report.checks)}`);
  }
  return report;
}

export function formatInspect(report: AnyRecord): string {
  return [
    `status: ${report.status}`,
    `flowId: ${report.flowId}`,
    `projectId: ${report.projectId ?? 'n/a'}`,
    `durationMs: ${report.durationMs}`,
    '',
    'checks',
    ...Object.entries(report.checks).map(
      ([key, value]) => `- ${key}: ${value ? 'pass' : 'fail'}`,
    ),
    '',
    'tasks',
    ...report.tasks.map(
      (task: AnyRecord) =>
        `- ${task.task_id ?? 'unknown'} | ${task.title ?? ''} | ${task.assignee ?? ''} | ${task.status ?? ''} | depends_on=${JSON.stringify(task.depends_on ?? [])} | evidence=${task.evidence_count ?? 0}`,
    ),
  ].join('\n');
}
