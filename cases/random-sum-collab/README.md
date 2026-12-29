# random-sum-collab

这个案例验证真实 AgentOffice Flow、Goal Plus Shared Plane、Git worktree 和 LLM 协作。Main 负责调度，Agent-A 与 Agent-B 并行产生随机数，Agent-C 在依赖完成后汇总，Main 最后交付。使用 `verify.mjs trajectory.json` 检查贡献者、依赖、Evidence、交付文本和 token usage。
