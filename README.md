# opendesk-group-hub

`opendesk-group-hub` 是独立于 OpenDesk 主仓的 **项目组（Flow × Goal-Plus）CLI 运行、自动化回归看护与多 Benchmark 评测中心**。

## 这个仓库是干嘛的？

OpenDesk 的 AgentOffice 项目组模式（主管 `Main` + 多名专业成员 `Sub` + Goal Plus Shared Plane + Git Worktree）在桌面端交互体验很好，但要做**自动化回归看护**和**批量 Benchmark 评测**时有两个现实痛点：

1. **不想把评测胶水塞进 OpenDesk 主干**：保持 OpenDesk 本体极简，不往主仓合入 benchmark 专用 CLI 参数、Harbor 策略或历史视图；
2. **需要复用并保护真实项目组**：直接按 `flowId` 复用桌面/调试环境里配好的人设（`agents.md`）、技能（`skills/`）、记忆（`MEMORY.md`）与模型配置，同时做到**不污染源配置、可多路并发、可稳定落盘验收、可按角色统计 Token 成本**。

因此本仓专门做两件事：

- **提供极薄的确定性 CLI 原语（`./bin/opendesk-group`）**：`list` / `clone` / `init` / `run` / `inspect`，在独立 Node.js 子进程中零侵入拉起外部 OpenDesk 源码的真实运行时，跑通任意指定项目组并导出脱敏轨迹；
- **将上层测试编排与外部 Benchmark 彻底解耦**：回归用例留在 `cases/`，Driver Agent 执行流程写在 `AGENTS.md` 与 `skills/`，各类外部评测（Terminal-Bench / SWE-bench / KernelBench / Infra Playground 等）作为独立一级目录放在 `benchmarks/`，全部通过同一套 CLI 契约接入。

---

## 整体架构图

```mermaid
flowchart TD
    subgraph Callers["上层调用方（编排与评测层）"]
        AGENT["Driver Agent SOP\nAGENTS.md 与 skills/run-group-eval"]
        CASES["快速回归看护集\ncases/ (如 random-sum-collab)"]
        BENCH["外部 Benchmark 适配层（独立一级目录）\nbenchmarks/ (Terminal-Bench / SWE-bench / KernelBench / Infra Playground)"]
    end

    subgraph CLI["核心 CLI 原语（bin/opendesk-group -> src/cli.ts）"]
        LIST["list\n列出源配置目录中的项目组"]
        CLONE["clone / init\n克隆已有 Flow 或按 team.json 初始化隔离目录"]
        RUN["run\n独立 Node 子进程驱动真实项目组跑完"]
        INSPECT["inspect\n通用协作健康度体检与断言"]
    end

    subgraph Isolation["隔离配置与安全边界（/tmp/...）"]
        CFG["隔离 config-dir\n清洗 reading/projects/历史任务\n关闭 local_service 与 AgentGate\n按 --memory 控制 MEMORY.md"]
        WS["任务工作区 workspace\n不静默改写，仅按权限挂载"]
        WRAP["goal-plus-shared-plane Wrapper\nexec 指向绝对路径 goal-plus-host (onedir)"]
    end

    subgraph Runtime["Node Option B 运行时（src/runtime/node-runner.ts）"]
        KERNEL["OpenDesk Live TS Runtime\ncreateKernelRuntime + 自定义 CliPlatform\nworker-entry.ts 直跑 OpenDesk 源码"]
        LIFE["生命周期控制（lifecycle.ts）\nexplicit 零竞态立项 / supervisor 自主立项\ngetFlowReadingView 双读稳定 settle\n按 config 范围回收子进程"]
        WATCH["可选 --watch 围观模式\nweb-watch.ts -> startWebApplication()"]
    end

    subgraph OpenDesk["外部 OpenDesk 源码仓（零修改）"]
        AO["AgentOfficeApplication\nFlowReadingScheduler + 热会话 + 记忆"]
        GP["Goal Plus Shared Plane MCP\ngoal-plus-host (Streamable HTTP + HMAC)"]
        GIT["项目中央 Git 仓与成员 linked worktree\nflows/{f}/resources/project/{p}/"]
    end

    subgraph Artifacts["观测与双层验收产物（/tmp/.../proof）"]
        TRAJ["脱敏 trajectory.json\n全量消息 + readingState + 原始 Shared Plane\n+ 按 Staff 拆分 usage_summary + Git 状态"]
        VERIFY["双层验收\n1) inspect --assert-collab 通用协作红线\n2) case / benchmark 官方 verifier 硬验收"]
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

## 目录结构与职责

| 路径 | 职责 |
|---|---|
| `bin/opendesk-group` | 跨工作目录直接可执行的 CLI 入口（通过本地 `tsx` loader 启动 `src/cli.ts`） |
| `src/cli.ts`、`src/list.ts` | 统一子命令分发（`list` / `clone` / `init` / `run` / `inspect`） |
| `src/clone.ts`、`src/init-group.ts`、`src/sanitize.ts` | 隔离配置生成、历史/worktree 清洗、端口冲突禁用、报告密钥脱敏（保留 token 计数） |
| `src/runtime/` | Option B 独立 Node 运行时、live TS `worker-entry.ts`、Goal Plus onedir wrapper、生命周期 settle 与进程范围清理、可选 `--watch` |
| `src/trajectory.ts`、`src/inspect.ts` | 导出全量脱敏轨迹与原始 Shared Plane 快照；通用协作健康检查与断言 |
| `cases/` | 轻量 L2 群协作回归用例（默认内置 `cases/random-sum-collab`） |
| `benchmarks/` | **独立一级目录**：各类外部 Benchmark 的薄适配层与模板，只依赖 CLI 契约 |
| `AGENTS.md`、`skills/run-group-eval/` | 给 Driver Agent 的标准化执行 SOP（copy/init → 配环境 → run → 验收诊断） |
| `scripts/e2e-random-sum.mjs` | 一键跑通 `cases/random-sum-collab` 真实 LLM E2E 的驱动脚本 |
| `tests/` | 针对 CLI、克隆清洗、脱敏、生命周期、通用检查与 verifier 的单元测试 |

---

## 核心设计边界与安全机制

- **零侵入 OpenDesk 主干**：直接加载外部 OpenDesk 仓库的 live TypeScript 源码（需 Node.js `>=22.19.0`，不使用 Bun 以避免 `better-sqlite3` N-API 崩溃），改完 OpenDesk 代码即刻可测。
- **不污染源配置、可多路并发**：
  - `clone` 默认为每次运行生成独立 `runFlowId`（`fresh-flow-id`），清空旧消息、`reading.json`、`projects.json`、`.gp`、旧 worktree 与历史任务，并自动关闭副本里的 `local_service` 和 `AgentGate` 以避免并发端口冲突；
  - 结束时按本 run 追踪的 PID 和 `config-dir` 范围清理 `goal-plus-host`，绝不误杀其他并发任务或桌面端 OpenDesk。
- **零竞态显式立项与稳定收尾**：
  - `--mode explicit` 先调用 `startSupervisorFlowProject` 初始化 Git 与 Shared Plane，再调用 `sendFlowMessage` 唤醒主管，避免与 1 秒 reading timer 竞争；`--mode supervisor` 仅发消息验证主管自主立项；
  - 终态等待通过公开 `getFlowReadingView` + `getFlowProjectView` 做双读稳定检查，遇到 `retryBatchId` / `retryFailure` 或 `--idle-timeout` 立即 fail-fast 并保留诊断轨迹。
- **凭证隔离与脱敏**：隔离运行目录和轨迹默认放在 `/tmp`，仓库 `.gitignore` 严格忽略 `runs/`、`tmp/`、`setting.json`、`clone-manifest.json` 等；报告层对 API Key、Token、Bearer 凭据自动脱敏，同时完整保留 `input_tokens` / `output_tokens` / `cache_read_input_tokens` 统计。

---

## 快速上手

```sh
npm install
npm run typecheck
npm test

# 1. 查看源配置目录中的已有项目组
./bin/opendesk-group list --config-dir "${OPENDESK_CONFIG_DIR:-$HOME/.opendesk}"

# 2. 方式 A：克隆已有真实项目组到隔离目录（支持 --memory keep|reset）
./bin/opendesk-group clone \
  --source-config "${OPENDESK_CONFIG_DIR:-$HOME/.opendesk}" \
  --flow-id <flow-id> \
  --out /tmp/group-clone \
  --workspace /tmp/group-workspace

# 2. 方式 B：按声明式 team.json 初始化隔离项目组
./bin/opendesk-group init \
  --source-config "${OPENDESK_CONFIG_DIR:-$HOME/.opendesk}" \
  --spec cases/random-sum-collab/team.json \
  --out /tmp/group-init \
  --workspace /tmp/group-workspace

# 3. 无头运行指定项目组（可加 --watch 打印 Web Office 实时围观地址）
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

# 4. 通用协作健康度检查与用例验收
./bin/opendesk-group inspect \
  --run-dir /tmp/group-proof \
  --format markdown \
  --assert-collab \
  --min-contributors 3
node cases/random-sum-collab/verify.mjs /tmp/group-proof/trajectory.json
```

常用附加参数：
- `--objective <text>`：显式模式单独指定项目目标；
- `--idle-timeout <sec>`：无状态变化超过阈值后提前失败退出；
- `--shared-plane-url <url>` / `OPENDESK_SHARED_PLANE_URL`：接入外部受管 Shared Plane 服务（跳过本地 wrapper）；
- `OPENDESK_GOAL_PLUS_BIN`：自定义 `goal-plus-host` 可执行路径（如 Linux 容器预装版本）。

---

## 内置 E2E 协作验证案例

`cases/random-sum-collab` 验证 4 角色显式协作闭环：`Main` 负责派发与审核，`Agent-A` 与 `Agent-B` 并行各自生成 `[100, 999]` 随机整数并写入 Shared Plane Evidence，`Agent-C` 通过 `depends_on` 依赖 A、B 读取证据并汇总求和，`Main` 复核后交付最终报告。

一键执行完整实测（默认读取 `$HOME/.opendesk` 与 `../OpenDesk`，产物落盘 `/tmp/opendesk-group-hub-e2e-proof`）：

```sh
npm run e2e:random-sum
```

---

## Benchmarks

外部 Benchmark 适配层独立放在一级目录 `benchmarks/`（见 [benchmarks/README.md](benchmarks/README.md) 与 [benchmarks/template/run-benchmark.mjs](benchmarks/template/run-benchmark.mjs)）。所有外部评测统一通过 `./bin/opendesk-group` 驱动项目组并消费 `trajectory.json` 与 `inspect` 输出，不把任何 benchmark 专用规则混入核心运行器。
