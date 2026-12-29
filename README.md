# opendesk-group-hub

`opendesk-group-hub` 是一个独立的 Node.js CLI，用于在隔离配置目录中运行、检查和复现 OpenDesk AgentOffice Flow 与 Goal Plus 项目群。核心 CLI 与 `benchmarks/` 分开，默认使用 live TypeScript runtime。

## 架构与安全

- `src/clone.ts` 复制 Flow、引用的 Staff 和模型配置到隔离目录，清理 reading state、消息、任务、项目资源、本地服务和 stale worktrees。
- `src/init-group.ts` 从声明式 `team.json` 创建项目群，并应用成员 skills、permissions 和 vendor。
- `src/runtime/node-runner.ts` 在独立 Node 子进程中初始化 OpenDesk runtime，使用公开 reading view 检查 retry 和 settle 状态。
- `src/trajectory.ts` 导出消息、reading state、project view、Shared Plane 磁盘快照、Git 和 Staff token usage，并对报告做密钥脱敏。
- 运行配置与轨迹放在 `/tmp`。仓库忽略 `runs/`、`tmp/`、`node_modules/`、配置文件和 review graph。

## 使用

```sh
npm install
./bin/opendesk-group list --config-dir "${OPENDESK_CONFIG_DIR:-$HOME/.opendesk}"
./bin/opendesk-group clone \
  --source-config "${OPENDESK_CONFIG_DIR:-$HOME/.opendesk}" \
  --flow-id <flow-id> \
  --out /tmp/group-clone \
  --workspace /tmp/group-workspace
./bin/opendesk-group init \
  --source-config "${OPENDESK_CONFIG_DIR:-$HOME/.opendesk}" \
  --spec cases/random-sum-collab/team.json \
  --out /tmp/group-init \
  --workspace /tmp/group-workspace
./bin/opendesk-group run \
  --opendesk "${OPENDESK_PATH:-../OpenDesk}" \
  --config-dir /tmp/group-init \
  --flow-id <runFlowId> \
  --workspace /tmp/group-workspace \
  --prompt-file cases/random-sum-collab/prompt.md \
  --out /tmp/group-proof \
  --mode explicit \
  --until delivered \
  --timeout 1800
./bin/opendesk-group inspect \
  --run-dir /tmp/group-proof \
  --format markdown \
  --assert-collab
node cases/random-sum-collab/verify.mjs /tmp/group-proof/trajectory.json
```

`--objective` 可以单独指定项目目标，`--idle-timeout` 指定无状态变化的秒数。`explicit` 模式先调用 `startSupervisorFlowProject`，再发送带同一 UUID 的首条消息。

## E2E 案例

`cases/random-sum-collab` 约束 Main、Agent-A、Agent-B、Agent-C 的角色、并行关系、依赖关系和 Evidence 格式。`npm run e2e:random-sum` 运行 live LLM 实验，默认使用 `$HOME/.opendesk` 和仓库旁的 `../OpenDesk`，产物放在 `/tmp/opendesk-group-hub-e2e-proof`。

## Benchmarks

外部 benchmark 适配说明和最小调用模板位于 `benchmarks/`。它们只调用 `./bin/opendesk-group`，不把 benchmark 特有逻辑混入项目群运行核心。
