# Harbor adapter

This adapter keeps Harbor-specific orchestration outside the OpenDesk source
repository:

1. Clone an existing five-person AgentOffice Flow into an isolated config.
2. Install the repository's shared `skills/harbor/SKILL.md` into every cloned
   staff profile.
3. Run the native OpenDesk runtime through `opendesk-group run`.
4. Copy the resulting workspace into the task's `environment/` directory,
   which Harbor uses as the container `/app` input.
5. Run Harbor with the `nop` agent so only the official task verifier runs.

The adapter does not add CLI flags or runtime branches to OpenDesk. The source
config and Flow are supplied explicitly, and the trajectory is kept alongside
the verifier job for inspection.

Example:

```bash
node benchmarks/harbor/run-goal-plus.mjs \
  --task /data/disk/yiyanzhi/tb41/tasks/bun-sourcemap-leak \
  --opendesk /data/disk/cuiduo/opendesk-harbor/source \
  --source-config /data/disk/cuiduo/opendesk-harbor/batch13/office \
  --flow-id b8ff6fca-cd03-44be-8445-982b9c111e0f
```

The task run is created under `/tmp` unless `--run-dir` is supplied. The
official verifier reads the copied task workspace; it does not inspect the
OpenDesk config directory.
