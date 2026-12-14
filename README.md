# mm-mcp

[![License: MIT](https://img.shields.io/badge/License-MIT-blue.svg)](LICENSE)
[![CI](https://github.com/ledthang/mm-mcp/actions/workflows/test.yml/badge.svg)](https://github.com/ledthang/mm-mcp/actions/workflows/test.yml)
[![Docker](https://github.com/ledthang/mm-mcp/actions/workflows/docker.yml/badge.svg)](https://github.com/ledthang/mm-mcp/actions/workflows/docker.yml)

An unofficial, self-hosted MCP server for MM Mega Market Vietnam. Give an MCP client access to the store catalog, your account and cart, with optional, explicitly confirmed cart mutations.

**Private, single-account integration.** Run one instance per trust boundary. It is not a public shopping API, a multi-tenant service, or an automated checkout system. Upstream behavior can change independently of this project.

## What you can do

| Capability | Browse | Account (default) | Account + writes |
| --- | :---: | :---: | :---: |
| Search products and inspect exact product details | Yes | Yes | Yes |
| Inspect account/store and saved addresses | — | Yes | Yes |
| Read cart and totals | — | Yes | Yes |
| Add, update or remove one cart item | — | — | Confirm |
| Checkout, place orders, pay or change delivery address | — | — | — |
| Tools advertised over HTTP | 2 | 7 | 10 |

Catalog prices are guest observations even when signed in. Member payable prices, stock counts and the selected checkout address are not established.

## Quick start

Requirements: Docker Engine with Compose v2, a private host, a TLS reverse proxy for remote use, and an explicit store code. Images are built for linux/amd64 and linux/arm64. Alternatively use Node.js 22+ directly; there are no npm runtime dependencies.

### 1. Deploy

```sh
git clone https://github.com/ledthang/mm-mcp.git
cd mm-mcp
umask 077
cp .env.example .env
cp compose.example.yml compose.yml
chmod 600 .env
```

Generate two independent secrets (run once for each):

```sh
openssl rand -hex 32
```

Edit .env. Replace the sample values for MCP_AUTH_TOKEN and MCP_SETUP_TOKEN; set MCP_SETUP_ORIGIN to your browser's exact HTTPS origin. Leave MCP_ALLOW_WRITES=false for the first deployment. The default Compose example binds to host loopback and persists credentials in a named volume. Configure your reverse proxy as described in the [deployment guide](docs/http.md).

```sh
docker compose pull
docker compose up -d
docker compose ps
curl -fsS http://127.0.0.1:3000/healthz
```

For a reproducible deployment, replace the image reference in compose.yml with a published version tag or an approved immutable digest. Do not assume a candidate version tag exists; see [releases](https://github.com/ledthang/mm-mcp/releases).

### 2. Configure the store/account

- **Browse only:** set MCP_MODE=browse and MM_STORE_CODE to the store you actually use (format b2c_ followed by 1–8 digits and _vi). No account setup is needed.
- **Account:** visit https://your-mcp.example.com/setup from the administrator network. Supply account credentials, explicit store code and the independent setup token. The operator must complete normal upstream login; CAPTCHA is not bypassed. Only a proved bearer and store are saved.

Check readiness after configuration:

```sh
curl -fsS http://127.0.0.1:3000/readyz
```

A 503 is expected for an unconfigured account or unavailable upstream proof. It is not a reason to delete the credential volume. [Account setup and recovery](docs/setup.md).

### 3. Connect an MCP client

Use **Streamable HTTP**, not OAuth or Dynamic Client Registration. Generic client configuration (adapt keys to the client's actual format):

```json
{
  "mcpServers": {
    "mm-mcp": {
      "url": "https://your-mcp.example.com/mcp",
      "headers": {
        "Authorization": "Bearer REPLACE_WITH_MCP_AUTH_TOKEN"
      }
    }
  }
}
```

Use a client-side secret store when available. Do not commit credentials to a shared client config. Allow client/proxy timeouts above 120 seconds and disable automatic write replay. The [client integration guide](docs/clients.md) includes MCPHub, stdio and a reproducible read-only HTTP handshake.

### 4. Smoke test and optionally enable writes

Start with tools/list and the expected tool count (2 or 7). Search a product, verify the detail matches its SKU and store, and in account mode verify auth and cart summary. Only then consider setting MCP_ALLOW_WRITES=true, recreating the container, reinitializing clients and verifying the ten-tool list.

Do not mutate the cart simply to check service health. See [operations](docs/operations.md).

## Tool surface

| Tool | Purpose |
| --- | --- |
| mm_search_products | Search one store's catalog |
| mm_get_product | Resolve a product by slug and optional expected SKU |
| mm_auth_status | Live account authentication proof |
| mm_get_delivery_context | Verified store, not checkout address selection |
| mm_list_addresses | Private saved address book |
| mm_get_cart | Current owner-bound cart lines |
| mm_cart_summary | Cart counts, totals and shipping labels |
| mm_add_to_cart | Add one SKU, with confirm: true |
| mm_update_cart_item | Update one exact line UID, with confirm: true |
| mm_remove_cart_item | Remove one exact line UID, with confirm: true |

[Arguments, result shapes and errors](docs/tools-reference.md).

## Cart safety contract

1. Read the current cart and obtain the operator's explicit confirmation for the intended change.
2. The server independently reads the owner's cart, validates the request and dispatches at most one mutation.
3. Post-read polling is bounded and **read-only**. Inspect the returned JSON report, not merely the MCP success envelope.

| Verdict | What it means | Consumer action |
| --- | --- | --- |
| applied | Observed state is consistent with intent | Inspect quantity/identity; do not replay |
| rejected | Pre-dispatch refusal or corroborated upstream refusal | Read and resolve the reason before any new intent |
| unknown | The mutation may already have applied | Stop writes, re-read and reconcile |

A duplicate report can contain historical state and zero new dispatches. The local intent guard and single HTTP writer do not provide backend exactly-once or protect against another browser, process or replica. Never retry an ambiguous mutation, including after a timeout or connection loss. [Cart consumer runbook](docs/cart-operations.md).

## Architecture

```text
Trusted MCP client ── HTTPS / static bearer ── private reverse proxy
                                                   │
                                           mm-mcp (one process)
                                            │       │        │
                                      catalog    account    cart
                                      guest      proof      guarded write
                                            └───────┴────────┘
                                                   │
                                         MM upstream GraphQL

Administrator ── restricted /setup ── proof ── private credential volume
```

Local stdio is also supported; it exposes all ten tools and does not use the HTTP mode or write-enable switch. Use trusted local clients only. [Architecture and limits](docs/architecture.md).

## Documentation

| Start here | Reference |
| --- | --- |
| [Deployment](docs/http.md) | [Configuration](docs/configuration.md) |
| [Account setup](docs/setup.md) | [Security model](docs/security.md) |
| [Client integration](docs/clients.md) | [Tool reference](docs/tools-reference.md) |
| [Operations and recovery](docs/operations.md) | [Cart safety](docs/cart-operations.md) |
| [Testing](docs/testing.md) | [Release readiness](docs/release-readiness.md) |

Full [documentation index](docs/README.md), including developer workflow and historical discovery records.

## Maturity and verification

A 2026-12-12 operator-approved MCPHub exercise observed simple add, update and removal; add required an independent read. A 2026-12-14 deployment passed all seven read-only tools after reliability and transport hardening. The newer polling and ambiguous-write behavior is covered by synthetic tests, not a repeated live write exercise. This is deliberately limited evidence.

See the [release gate](docs/release-readiness.md) for unresolved measurements and integration gaps. Report issues with sanitized reproductions only. Do not paste passwords, tokens, session IDs, addresses or private cart data.

## Development and license

```sh
npm test
```

Node.js 22 and 24 are tested in CI. No external upstream requests in the offline suite. See [contributing](CONTRIBUTING.md). Licensed under [MIT](LICENSE); the npm package is private to prevent accidental publication.
