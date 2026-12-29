# Driver Agent SOP

1. 用 `git status -sb` 确认仓库起点。源配置使用 `${OPENDESK_CONFIG_DIR:-$HOME/.opendesk}`，不要改源目录。
2. 用 `./bin/opendesk-group list` 读取 Flow，或用 `clone` / `init` 创建新的隔离配置目录。运行目录和 workspace 放在 `/tmp`。
3. `run` 前确认 `OPENDESK_PATH`、Flow ID、prompt 和 timeout。默认 `--mode explicit`。
4. 运行后检查 `trajectory.json`、`./bin/opendesk-group inspect --assert-collab` 和案例 verifier。失败时保留轨迹，读取 failure、reading state、Shared Plane 和 Git 状态定位。
5. 结束时确认子进程退出，`ps -axo pid=,command=` 中没有本次 `goal-plus-host` 或 `opendesk-group`，再检查 OpenDesk 源仓和 `${OPENDESK_CONFIG_DIR:-$HOME/.opendesk}` 没有变化。
6. 不要把 `setting.json`、密钥、`runs/` 或临时配置提交到仓库。
