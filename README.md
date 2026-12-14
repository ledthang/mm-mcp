# mm-mcp

[![License: MIT](https://img.shields.io/badge/License-MIT-blue.svg)](LICENSE)

Unofficial self-hosted Model Context Protocol (MCP) server for MM Mega Market Vietnam.
Ten catalog, account and cart tools. Zero npm dependencies; Node.js 22+; native Streamable HTTP or stdio.

## Quick start — Docker

```sh
cp .env.example .env
cp compose.example.yml compose.yml
# Edit .env: independent random secrets, exact HTTPS setup origin and mode.
docker compose up -d
```

Image: `ghcr.io/ledthang/mm-mcp:latest` (linux/amd64 and linux/arm64).
Use a published version tag or digest for reproducibility. Keep the service private;
terminate TLS at a trusted reverse proxy and restrict setup to administrators.

- **Account mode:** open `/setup` on the configured origin and sign in with your store
  code and setup token. The credential is saved to the mounted data volume. Seven
  read tools are available by default; set `MCP_ALLOW_WRITES=true` to enable cart writes.
- **Browse mode:** set `MCP_MODE=browse` and `MM_STORE_CODE` to the actual store code.
  Only the two catalog tools are available; no upstream account credential is needed.

Connect a Streamable HTTP client to `https://your-mcp.example.com/mcp` with the
`Authorization: Bearer <MCP_AUTH_TOKEN>` header. Use static bearer, not OAuth/DCR.
See [HTTP deployment and troubleshooting](docs/http.md).

## Tools

| Tool | Context | Arguments |
| --- | --- | --- |
| `mm_search_products` | guest | `query`, `page_index?`, `page_size?` |
| `mm_get_product` | guest | `url_key`, `expected_sku?` |
| `mm_auth_status` | account | none |
| `mm_get_delivery_context` | account | none |
| `mm_list_addresses` | account | `page_index?`, `page_size?` |
| `mm_get_cart` | account | none |
| `mm_cart_summary` | account | none |
| `mm_add_to_cart` | cart write | `sku`, `quantity`, `confirm: true` |
| `mm_update_cart_item` | cart write | `item_uid`, `quantity`, `confirm: true` |
| `mm_remove_cart_item` | cart write | `item_uid`, `confirm: true` |

Account reads prove authentication live. Catalog remains guest-priced even in account
mode, using the verified store. HTTP readiness and catalog preflight share a positive
15-second proof cache keyed to the locally revalidated credential.

## Cart safety

The server resolves the owner's cart internally; callers cannot supply a cart ID.
Each confirmed write validates a fresh pre-read, dispatches at most one mutation,
then observes the cart again. Clean unchanged snapshots can trigger read-only polling
after 1, 2 and 4 seconds within a shared 25-second post-read budget.

A normal MCP result is not proof of success: inspect the JSON text report.

- `applied`: observed state is consistent with the intent, not proof of causality.
- `rejected`: pre-dispatch refusal or corroborated upstream refusal.
- `unknown`: the write may already have applied. Read the cart; never automatically retry.

Inspect `dispatched` and `mutation_count` (dispatch attempts in this invocation, not
guaranteed backend execution). Duplicate intents have no new dispatch. The bounded
local guard resets on restart and is not backend exactly-once. No checkout, order,
bulk clear or address selection is implemented.

## Verification

On 2026-12-12 an operator-approved MCPHub smoke test exercised all ten tools. One
simple add became visible after an independent read; one update matched absolute
quantity; remove restored the empty cart. No checkout/order occurred.
On 2026-12-14 reliability and HTTP hardening passed Node 22/24 CI and code review;
the deployed revision passed all seven read-only tools. The newer write polling and
outcome behavior have synthetic coverage, not a repeated live mutation test.
See [release readiness](docs/release-readiness.md) for evidence boundaries.

## Local stdio

Run `node src/server.mjs` directly (not npm start as an MCP subprocess).
Set `MM_STORE_CODE` for guest catalog. Use `npm run auth:setup` for operator-local
credential setup; see [setup](docs/setup.md). The credential is resolved from
`MM_AUTH_FILE`, then `XDG_DATA_HOME/mm-mcp/auth.json`, then
`~/.local/share/mm-mcp/auth.json`. Stdio exposes ten tools; writes require confirmation.

## Testing

```sh
npm test
```

Eleven offline suites, including real local HTTP and stdio fixtures. CI runs Node
22 and 24. No real store requests in offline tests. Opt-in [live gates](docs/testing.md)
are separate. The cart gate requires explicit approval, adds one real item and does
not automatically clean up. Allow HTTP client/proxy timeouts above 120 seconds:
cold catalog proof plus search and a cart write can each take about 75 seconds.
A client timeout does not establish write failure.

## Documentation

- [HTTP deployment](docs/http.md)
- [Tool reference](docs/tools-reference.md)
- [Setup and credential lifecycle](docs/setup.md)
- [Testing and live gates](docs/testing.md)
- [Release readiness](docs/release-readiness.md)
- [Architecture](docs/architecture.md)
- [Historical cart contract discovery](docs/cart-write-contract.md)
- [Historical MCP audit](docs/mcp-audit.md)

## Limitations

Observed prices are not guaranteed payable prices. Stock labels do not prove counts;
member pricing, selected delivery address, store discovery, quantity constraints and
checkout remain unverified. No automatic credential refresh, OAuth, GET SSE, MCP
resources/prompts or metrics endpoint. Not certified for every MCP client.

## License

[MIT](LICENSE). The npm package remains private to prevent accidental publication.
