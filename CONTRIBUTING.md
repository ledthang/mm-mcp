# Contributing

Use Node.js 22 or newer. CI tests Node 22 and 24. The project has no npm dependencies.

```sh
git clone https://github.com/ledthang/mm-mcp.git
cd mm-mcp
npm test
node scripts/consumer-acceptance.mjs
```

Offline tests use synthetic upstreams and local child processes. Do not add real credentials, addresses, cart identifiers, private hostnames, cookies or captured customer data to tests, logs, issues or PRs. Use synthetic fixtures.

## Change checklist

- Keep the fixed upstream origin, strict schemas, owner binding and explicit confirmation.
- For cart changes, prove at most one dispatch, preserved uncertainty and no automatic replay or compensation. Test delayed visibility, timeouts, duplicate intents, concurrent changes and credential rotation as appropriate.
- For HTTP changes, test real local JSON-RPC transport, authentication/origin, mode capability gating, session behavior and bounded concurrency.
- Update tool descriptions, tool reference and affected operator guides when changing contracts. Distinguish implemented, synthetic-tested and live-observed evidence.
- Include regression tests and CI results. A public PR should not require live MM credentials.
- Live requests are separate opt-in activities. Live cart writes require explicit operator approval; never run them as normal CI or automated release tests.

See [architecture](docs/architecture.md), [testing](docs/testing.md) and [security](docs/security.md).

## Reporting problems

Include version/revision, transport, mode, fixed error code and a sanitized reproduction. Do not submit tokens, passwords, full request/response bodies, addresses or private cart data. Security reports should use an available private maintainer contact method.

## Releases

Follow the [release readiness gate](docs/release-readiness.md). Keep package/server version aligned with the release tag. Review source/CI, verify published image identity, perform read-only deployment smoke and record outstanding limitations. Do not claim unverified upstream behavior.

## Public/private boundary

Do not commit or post instance-specific deployment configuration, infrastructure inventory, internal hostnames/addresses, account/store choices, client configuration, local filesystem paths, production incident records or private benchmark results. This applies to source, docs, issues, PRs, comments, release notes and CI logs. Use synthetic examples and reproducible public CI evidence only. Keep personal operational tasks in private trackers.
