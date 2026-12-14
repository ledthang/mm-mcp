# Release verification

The project publishes bounded evidence about the software, not individual deployments.

| Scope | Evidence |
| --- | --- |
| Cart reliability | #10: offline regression and code review |
| HTTP hardening | #11: offline regression and code review |
| Documentation | #12: CI and code review |
| Release v0.1.0 | [Release acceptance](https://github.com/ledthang/mm-mcp/actions/runs/49237658790): anonymous image pull, native amd64/arm64 startup, browse-mode protocol and session smoke |

Limited live observation supports simple cart add, update and removal. Current reconciliation and ambiguous outcomes have synthetic regression coverage; broader live behavior is not established. Prices, stock, address binding and quantity constraints are not guaranteed. No checkout, automatic refresh or distributed exactly-once support.

## Operator acceptance

Each independent deployment must verify private network/TLS, access control, credential storage, image identity, backup and recovery, liveness/readiness, tool discovery, safe read-only smoke, and representative resource usage. See [operations](operations.md), [security](security.md), and [testing](testing.md). Live writes require separate authorization.

Track reusable software validation in #13, setup UX in #7 and upstream contract gaps in #8. Keep deployment-specific evidence in private operational records.
