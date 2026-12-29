# Benchmarks

Benchmark adapters stay separate from the core group runner. Terminal-Bench, SWE-bench, KernelBench and Infra Playground adapters should create an isolated config with `./bin/opendesk-group clone` or `./bin/opendesk-group init`, invoke `./bin/opendesk-group run`, and consume `trajectory.json` plus `./bin/opendesk-group inspect` as the result contract.

The default OpenDesk path is `${OPENDESK_PATH:-../OpenDesk}` and the default source config is `${OPENDESK_CONFIG_DIR:-$HOME/.opendesk}`.
