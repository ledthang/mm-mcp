# Release verification

The project publishes bounded evidence about the software, not individual deployments.

| Scope | Evidence |
| --- | --- |
| Cart reliability | #10: offline regression and code review |
| HTTP hardening | #11: offline regression and code review |
| Documentation | #12: CI and code review |
| Release v0.1.0 | [Release acceptance](https://github.com/ledthang/mm-mcp/actions/runs/49237658790): anonymous image pull, native amd64/arm64 startup, browse-mode protocol and session smoke |

Limited live observation supports simple cart add, update and removal. Current reconciliation and ambiguous outcomes have synthetic regression coverage; broader live behavior is not established. Prices, stock, address binding and quantity constraints are not guaranteed. No checkout, automatic refresh or distributed exactly-once support.

## Native candidate acceptance

Run **Release acceptance** from Actions on the candidate ref (or `gh workflow run release-acceptance.yml --ref <ref>` once the workflow is on the default branch). It builds that checkout separately on native Linux amd64 and arm64 runners. It neither publishes nor pulls a release tag. For evidence about a published registry image, validate its immutable digest separately.

The runner uses the example Compose deployment with networking and published ports disabled. It checks health, readiness, access control and protocol tool discovery with synthetic configuration, then tests recovery by recreating the service with a corrected store. It logs loopback `tools/list` p50/p95/max latency (100 calls, concurrency 4) and peak cgroup v2 memory, including the in-container probe. These are protocol baselines, not upstream latency or production capacity measurements.

## Operator acceptance

Each independent deployment must verify private network/TLS, access control, credential storage, image identity, backup and recovery, liveness/readiness, tool discovery, safe read-only smoke, and representative resource usage. See [operations](operations.md), [security](security.md), and [testing](testing.md). Live writes require separate authorization.

Track reusable software validation in #13, setup UX in #7 and upstream contract gaps in #8. Keep deployment-specific evidence in private operational records.
