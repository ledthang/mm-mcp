# Operations and recovery

Use this runbook for an existing private Docker Compose deployment. Commands assume the repository's example service name, mm-mcp. Adapt paths/names for your host. Preserve the auth volume across routine upgrades.

## Health signals

| Signal | What it proves | What it does not prove |
| --- | --- | --- |
| Container running / healthz 200 | HTTP process responds | Upstream/account availability |
| readyz 200 in browse mode | Store code has valid format | Store exists or upstream works |
| readyz 200 in account mode | Recent positive credential proof | Current cart state, all tools working |
| mm_auth_status | Fresh upstream account/store proof | Write availability or payable price |
| mm_cart_summary | Fresh cart read | Checkout selection or causal effect of prior write |

Container health uses /healthz only, intentionally. Restarting on an upstream proof failure can discard sessions/intent guard without solving the outage. Use health/readiness separately. There is no built-in Prometheus metrics endpoint.

```sh
docker compose ps
curl -fsS http://127.0.0.1:3000/healthz
curl -fsS http://127.0.0.1:3000/readyz
docker compose logs --tail=100 mm-mcp
```

Logs may contain private operational data; inspect locally and sanitize before sharing. Never print the full environment or auth file for diagnostics.

## Smoke test

After bootstrap, upgrade or rollback:

1. Verify deployed image revision/digest matches the intended release; container running, no restart loop.
2. Check liveness and readiness.
3. Initialize through the actual client/proxy, confirm tools/list count (2/7/10), ping.
4. Search a product, select one returned slug and expected SKU, verify exact detail/store.
5. In account mode, call auth status, delivery context, cart summary and cart detail. If authorized, test the address list privately without retaining address contents.
6. Compare cart baseline to current state; no mutation should be part of routine health smoke.
7. Verify client reconnects after session replacement.

A write test requires separate explicit approval, an isolated baseline and exact intended cleanup. Never use a protected shopping cart as a test fixture. The [cart runbook](cart-operations.md) is mandatory for unknown outcomes.

## Upgrade

Prefer published version tags or immutable image digests. Record previous reference and image identity before upgrading; verify release notes and evidence gaps.

```sh
docker compose images
docker image inspect "$(docker compose images -q mm-mcp)" --format '{{.Id}} {{json .RepoDigests}} {{index .Config.Labels "org.opencontainers.image.revision"}}'
```

Pause automated clients and resolve in-flight/unknown writes first. A restart clears session and intent state. Back up configuration and credential volume securely. Edit compose.yml to the approved target, then:

```sh
docker compose pull mm-mcp
docker compose up -d --no-deps mm-mcp
docker compose ps
```

Reinitialize clients and perform smoke tests. Do not replay previous writes on reconnect. If using latest, verify the actual OCI revision rather than assuming pull obtained the expected build.

## Rollback

Stop writes, reconcile any unknown outcome, restore the previously approved image reference in compose.yml and recreate the service:

```sh
docker compose up -d --no-deps mm-mcp
```

Pull the previous digest if not available locally. Preserve the credential volume. Confirm the old revision and rerun smoke. Rollback does not reverse any upstream cart changes, nor restore in-memory intent guard.

## Backup and restore

Persist the private .env, compose.yml and credential volume using the host's established encrypted backup process. Do not copy them to a public repository or ordinary log store. For a consistent recovery point, quiesce writes/setup and stop the service before backing up the credential directory. Verify backups are accessible only to authorized administrators.

Restore into an isolated stopped instance with the correct runtime ownership and permissions (directory 0700, auth file 0600). Start, check readiness and prove the account/store before reconnecting clients. Never restore a credential merely because upstream is unavailable; it may be expired or revoked. Do not use docker compose down -v for a routine upgrade: it deletes named volumes.

## Capacity and observability

The implementation caps active HTTP tools at eight and cart writes at one. Readiness/catalog preflight coalesce positive proofs; account reads remain live. Start with modest client concurrency. A 503 can indicate overload, exclusive setup, write exclusion or session cap; reduce concurrency rather than replaying mutations.

Measure on your own deployment:

```sh
docker stats --no-stream "$(docker compose ps -q mm-mcp)"
```

Capture idle CPU/memory and repeat during representative read-only workload. Measure client latency, error rate and restart count. Resource limits must be based on measurement; no minimum RAM or throughput SLA is established. Do not run writes solely for a load test without separate approval.

## Incident decision tree

| Incident | Immediate action |
| --- | --- |
| No liveness | Inspect container state, local port and logs; check image revision |
| Readiness failure | Check config and auth status; distinguish invalid credential from upstream outage |
| Client gets 401/403 | Verify bearer/Origin/proxy configuration; do not disable auth |
| Tool 503 | Reduce concurrency; avoid restarting merely to clear guard |
| Unknown mutation / timeout | Freeze writes; read current cart independently; reconcile |
| Unexpected account or store | Stop writes, isolate instance and verify credential binding |
| Suspected secret leak | Isolate service and follow [security incident procedure](security.md#secret-incident) |

For public bug reports include sanitized version, transport, mode, tool name, fixed error code and reproducible synthetic scenario. Never include address book, auth file, complete tool output or private URLs.
