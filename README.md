# opendesk-group-hub

`opendesk-group-hub` 是独立于 OpenDesk 主仓的命令行工具与测试框架，用于在隔离环境中以无头（Headless）方式运行、验证与评测 OpenDesk AgentOffice 项目组（`Flow × Goal-Plus`）。

## 项目定位

在 OpenDesk AgentOffice 项目组模式下，主管（`Primary`）与专业成员（`Sub`）通过 Goal Plus Shared Plane 与独立 Git Worktree 协同完成任务。为支持持续回归验证及多基准评测（Benchmark），本仓库提供独立于 OpenDesk 产品主干的工程运行基础设施，核心解决以下问题：

1. **核心与评测解耦**：保持 OpenDesk 主仓架构边界清晰，不在主干中引入评测专用的 CLI 参数、外部平台策略或历史视图代码。
2. **复用真实项目组配置**：支持按 `flowId` 复用既有项目组的人设规范（`agents.md`）、私有技能（`skills/`）、长期记忆（`MEMORY.md`）与模型配置，同时保证源配置目录不可变、支持多实例并发执行。
3. **统一执行与观测契约**：通过标准化的命令行原语与脱敏轨迹产物，为内部回归测试套件及各类外部基准测试提供一致的接入接口。

仓库按职责划分为两层：

- **核心执行层（`./bin/opendesk-group`）**：提供 `list`、`clone`、`init`、`run`、`inspect` 五个确定性子命令，在独立 Node.js 进程中直接加载外部 OpenDesk 源码运行时，执行指定项目组并输出结构化轨迹与健康检查结果。
- **扩展与编排层**：回归用例集中于 `cases/`，自动化执行规程定义于 `AGENTS.md` 与 `skills/`，各类外部基准测试（Terminal-Bench、SWE-bench、KernelBench、Infra Playground 等）统一置于独立一级目录 `benchmarks/`，仅通过 CLI 契约调用核心能力。

---

## 系统架构

```mermaid
flowchart TD
    subgraph Callers["调用与编排层"]
        AGENT["自动化执行规程\nAGENTS.md 与 skills/run-group-eval"]
        CASES["回归测试套件\ncases/ (含 random-sum-collab)"]
        BENCH["外部基准适配层（独立一级目录）\nbenchmarks/ (Terminal-Bench / SWE-bench / KernelBench / Infra Playground)"]
    end

    subgraph CLI["核心命令行接口（bin/opendesk-group -> src/cli.ts）"]
        LIST["list\n列举源配置目录中的项目组"]
        CLONE["clone / init\n克隆既有 Flow 或基于 team.json 初始化隔离配置"]
        RUN["run\n启动独立 Node 进程执行指定项目组"]
        INSPECT["inspect\n输出协作健康报告与通用断言结果"]
    end

    subgraph Isolation["隔离运行环境（/tmp/...）"]
        CFG["隔离配置目录 config-dir\n清理历史消息/阅读状态/项目绑定/旧 Worktree\n禁用 local_service 与 AgentGate\n按 --memory 策略保留或重置 MEMORY.md"]
        WS["目标任务工作区 workspace\n按角色配置只读或读写目录权限"]
        WRAP["goal-plus-shared-plane 包装脚本\n以绝对路径调用 goal-plus-host (onedir)"]
    end

    subgraph Runtime["Node 进程内运行时（src/runtime/node-runner.ts）"]
        KERNEL["OpenDesk 源码运行时\ncreateKernelRuntime + 自定义 CliPlatform\nworker-entry.ts 直接加载 Worker 源码"]
        LIFE["生命周期管理（lifecycle.ts）\nexplicit 显式立项 / supervisor 自主立项\n基于 getFlowReadingView 的双读稳态判定\n按配置范围回收子进程"]
        WATCH["可选 --watch 实时观测服务\nweb-watch.ts -> startWebApplication()"]
    end

    subgraph OpenDesk["外部 OpenDesk 仓库（无源码修改）"]
        AO["AgentOfficeApplication\nFlowReadingScheduler / 热会话 / 成员记忆"]
        GP["Goal Plus Shared Plane MCP\ngoal-plus-host (Streamable HTTP + HMAC)"]
        GIT["项目中央 Git 仓库与成员 linked worktree\nflows/{f}/resources/project/{p}/"]
    end

    subgraph Artifacts["轨迹产物与自动化验证"]
        TRAJ["脱敏 trajectory.json\n全量消息 / readingState / 原始 Shared Plane\n按成员拆分的 usage_summary / Git 状态"]
        VERIFY["双层验证机制\n1) inspect --assert-collab 通用协作断言\n2) 用例或基准专属 verifier 结果校验"]
    end

    AGENT --> LIST
    AGENT --> CLONE
    AGENT --> RUN
    AGENT --> INSPECT
    CASES --> CLONE
    CASES --> RUN
    BENCH --> CLONE
    BENCH --> RUN

    CLONE --> CFG
    CLONE --> WS
    RUN --> WRAP
    RUN --> KERNEL
    CFG --> KERNEL
    WS --> KERNEL
    WRAP --> GP

    KERNEL --> LIFE
    KERNEL -.可选.-> WATCH
    KERNEL --> AO
    AO --> GP
    AO --> GIT

    LIFE --> TRAJ
    TRAJ --> INSPECT
    INSPECT --> VERIFY
```

---

## 目录结构

| 路径 | 说明 |
|---|---|
| `bin/opendesk-group` | 可执行 CLI 入口，通过仓库内 `tsx` loader 启动 `src/cli.ts`，支持任意工作目录调用 |
| `src/cli.ts`、`src/list.ts` | 命令行参数解析、子命令路由与持久化 Flow 列表查询 |
| `src/clone.ts`、`src/init-group.ts`、`src/sanitize.ts` | 隔离配置目录构建、历史状态与残留 Worktree 清理、并发端口服务禁用、报告凭据脱敏 |
| `src/runtime/` | 独立 Node 运行时、TypeScript `worker-entry.ts`、Goal Plus 可执行文件包装、生命周期与子进程回收、可选 Web 实时观测 |
| `src/trajectory.ts`、`src/inspect.ts` | 轨迹归档与脱敏导出、通用协作健康指标统计与断言校验 |
| `cases/` | 端到端协作回归用例集（内置 `cases/random-sum-collab`） |
| `benchmarks/` | 独立一级目录，存放外部基准测试适配说明与统一调用模板 |
| `AGENTS.md`、`skills/run-group-eval/` | 面向自动化代理的标准执行与诊断规程 |
| `scripts/e2e-random-sum.mjs` | `cases/random-sum-collab` 端到端实测执行脚本 |
| `tests/` | 覆盖 CLI 入口、配置克隆、脱敏策略、生命周期控制、健康检查与校验器的单元测试 |

---

## 设计约束与安全机制

- **零侵入外部 OpenDesk 仓库**：以 Node.js（`>=22.19.0`）进程内方式直接加载指定 OpenDesk 仓库的 TypeScript 源码，不修改 OpenDesk 源码树；不使用 Bun 运行时以避免原生模块 `better-sqlite3` 的 N-API 兼容性问题。
- **配置隔离与并发安全**：
  - `clone` 默认为单次执行生成独立的 `runFlowId`（`fresh-flow-id`），清理历史消息、`reading.json`、`projects.json`、`.gp` 状态目录、旧 Worktree 与历史任务记录，并禁用副本中的员工本地服务（`local_service`）与 `AgentGate`，避免多路并发时的端口冲突。
  - 运行结束时仅按当前实例追踪的 PID 与 `config-dir` 路径范围回收 `goal-plus-host` 子进程，不影响其他并发运行实例或桌面端 OpenDesk。
- **确定性立项与稳态退出**：
  - `--mode explicit` 先调用 `startSupervisorFlowProject` 完成 Git 仓库与 Shared Plane 初始化，再调用 `sendFlowMessage` 投递任务消息，消除与 1 秒周期 `FlowReadingScheduler` 轮询之间的竞态；`--mode supervisor` 仅发送消息，用于验证主管自主立项流程。
  - 通过公开接口 `getFlowReadingView` 与 `getFlowProjectView` 执行连续双读稳态判定；检测到成员 `retryBatchId` / `retryFailure`、异常中止或 `--idle-timeout` 超时时立即失败退出并保留诊断轨迹。
- **凭据保护**：临时运行目录与轨迹产物默认输出至 `/tmp`，`.gitignore` 显式忽略 `runs/`、`tmp/`、`setting.json`、`clone-manifest.json` 等文件；报告导出阶段自动脱敏 API Key、Token 及 Bearer 凭据，同时完整保留各成员的 Token 计数统计（`input_tokens`、`output_tokens`、`cache_read_input_tokens`）。

---

## 使用说明

```sh
npm install
npm run typecheck
npm test

# 1. 查询源配置目录中已有的项目组
./bin/opendesk-group list --config-dir "${OPENDESK_CONFIG_DIR:-$HOME/.opendesk}"

# 2. 方式一：克隆既有项目组至隔离目录（支持 --memory keep|reset）
./bin/opendesk-group clone \
  --source-config "${OPENDESK_CONFIG_DIR:-$HOME/.opendesk}" \
  --flow-id <flow-id> \
  --out /tmp/group-clone \
  --workspace /tmp/group-workspace

# 2. 方式二：基于声明式 team.json 初始化隔离项目组
./bin/opendesk-group init \
  --source-config "${OPENDESK_CONFIG_DIR:-$HOME/.opendesk}" \
  --spec cases/random-sum-collab/team.json \
  --out /tmp/group-init \
  --workspace /tmp/group-workspace

# 3. 执行项目组任务（附加 --watch 可输出本地 Web Office 实时观测地址）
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

# 4. 执行通用协作检查与用例校验
./bin/opendesk-group inspect \
  --run-dir /tmp/group-proof \
  --format markdown \
  --assert-collab \
  --min-contributors 3
node cases/random-sum-collab/verify.mjs /tmp/group-proof/trajectory.json
```

附加选项与环境变量：

- `--objective <text>`：在 `explicit` 模式下单独指定项目目标摘要。
- `--idle-timeout <sec>`：设置状态无变化超时阈值（秒），超时后提前终止并导出诊断信息。
- `--shared-plane-url <url>` / `OPENDESK_SHARED_PLANE_URL`：连接外部托管的 Shared Plane 服务，跳过本地包装脚本生成。
- `OPENDESK_GOAL_PLUS_BIN`：覆盖默认 `goal-plus-host` 二进制路径（适用于 Linux 或容器环境）。

---

## 端到端协作验证用例

`cases/random-sum-collab` 用于验证四角色显式协作链路：主管 `Main` 负责任务拆解、调度与交付审核；`Agent-A` 与 `Agent-B` 并行生成 `[100, 999]` 范围内的随机整数并向 Shared Plane 提交 Evidence 与共享文件；`Agent-C` 通过 `depends_on` 依赖两者，读取并核验上游证据后计算精确总和并提交汇总 Evidence；最终由 `Main` 核验交付。

执行完整端到端验证（默认读取 `$HOME/.opendesk` 与 `../OpenDesk`，产物输出至 `/tmp/opendesk-group-hub-e2e-proof`）：

```sh
npm run e2e:random-sum
```

---

## 基准测试扩展（Benchmarks）

外部基准测试适配代码与说明统一维护于一级目录 `benchmarks/`（参见 [benchmarks/README.md](benchmarks/README.md) 与 [benchmarks/template/run-benchmark.mjs](benchmarks/template/run-benchmark.mjs)）。各基准适配器仅通过 `./bin/opendesk-group` 驱动项目组并消费 `trajectory.json` 与 `inspect` 结果，确保基准特有逻辑不侵入核心运行层。
