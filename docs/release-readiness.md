# Release readiness — v0.1.0 candidate

| Date | Scope | Evidence and limits |
| --- | --- | --- |
| 2026-12-12 | Operator-approved MCPHub live exercise, all ten tools | Simple add dispatched once; immediate read did not see item, independent read did. One update 1 → 2 matched absolute quantity; remove restored empty cart. Operator confirmed add/update in UI. No checkout/order. |
| 2026-12-14 | Cart reliability, PR #10 | Node 22/24 CI and Codex review passed. Bounded polling, exact increment, ambiguous/duplicate results and single dispatch covered by synthetic regression. |
| 2026-12-14 | HTTP hardening, PR #11 | Node 22/24 CI and Codex review passed. Proof cache, rotation, setup rejection, sessions and concurrency covered by HTTP fixtures. |
| 2026-12-14 | Deployed revision `9ce42c2` | Docker publish and pull succeeded; running revision matched, health healthy, restart count zero. Seven read tools passed through MCPHub, search/detail matched SKU, cart remained empty. |
| 2026-12-14 | GHCR access | Anonymous registry metadata and deployed digest match verified for amd64. Deployment pull succeeded; CI built amd64/arm64. Clean anonymous full layer pull on a fresh host not independently tested. |

No private account, cart or credential identifiers retained here. Scoped observations, not universal certification.

## Release gate

- [x] Reliability and HTTP hardening merged/deployed, CI/review passed.
- [x] Seven production read-only tools smoke-tested.
- [x] Documented static bearer, setup origin, and safe cart outcomes.
- [ ] Measure container CPU/RSS at idle and under representative load.
- [ ] CI/review of documentation candidate, then version tag and release.
- [ ] Verify versioned GHCR image publication.

Resource measurement pending: container health was available but SSH host discovery returned
HTTP 401. Host-wide statistics are not container usage. Suggested operator-local command:
`docker stats --no-stream mm-mcp`. Do not run live writes solely for benchmarking
without separate approval.

## Known gaps

- New polling/ambiguous outcome behavior synthetic-tested only, not repeated live writes
  or reproduced ambiguous mapping through deployed MCPHub. Never automatically retry unknown.
- One simple absolute update does not prove all subtypes, merge behavior, constraints,
  stock counts, promotions or backend exactly-once.
- Browser setup lifecycle, broader client/protocol certification, account-default store
  discovery, authenticated payable prices and selected delivery address remain open.
- No checkout/orders, auto credential refresh, OAuth or GET SSE. Arm64 runtime smoke not recorded.

The initial release is a limited self-hosted integration, not a guarantee of upstream compatibility.

## Operator production acceptance checklist

Before exposing an instance to a trusted production client:

- [ ] Private network/TLS proxy and separate administrator access rules are configured.
- [ ] Independent secrets generated; config and credential volume protected.
- [ ] Approved immutable image revision recorded; restart/rollback path understood.
- [ ] Liveness, readiness, expected tool count and actual client smoke pass.
- [ ] Mode and write capability match the trust boundary; automated replay disabled.
- [ ] Backup/restore procedure and incident owner established.
- [ ] Resource/latency measurements collected for this deployment.

These are deployment-specific operator gates, not automatically satisfied by CI or
this repository's historical smoke test. See [security](security.md),
[operations](operations.md) and [configuration](configuration.md).
