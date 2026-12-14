# Architecture and runtime contract

Minimal Node.js service using native HTTP, fetch, crypto and filesystem APIs. No npm dependencies. The runtime is a single process with in-memory sessions and intent guard, not a distributed transactional service.

## Modules

| Module | Responsibility |
| --- | --- |
| src/server.mjs | Shared JSON-RPC dispatcher, MCP tool schemas, stdio framing |
| src/http.mjs | HTTP authentication, setup, readiness, sessions, concurrency and proof cache |
| src/catalog.mjs | Guest catalog CARD/ENRICH and exact product detail projection |
| src/account.mjs | Strict credential loader, account/store proof, address and cart reads |
| src/cart.mjs | Owner-bound cart mutation, intent guard, observed-state reconciliation |
| scripts/auth-setup.mjs | Operator CLI and reusable bounded login/proof/atomic storage routine |

## Data flows

```text
MCP transport ─── shared dispatch ─── catalog / account / cart
      │                 │                    │
 HTTP session       schema checks          native fetch
 + capability mode                          │
 + limits                        fixed MM GraphQL endpoint
      │
 private setup ── login + proof ── private auth file
```

Catalog uses a fixed store for each call. Stdio/browse obtain it from explicit configuration; account HTTP obtains it from credential-bound proof and passes it to a per-call catalog instance. Catalog uses the guest view, not account pricing.

Account reads load the auth file and prove customer/store on every call. HTTP readiness/catalog preflight uses a 15-second positive cache and coalesced pending proof keyed to credential identity. A local file check precedes cache use; setup invalidates cache. The cache is not a guarantee of immediate upstream revocation detection.

Cart writes load credentials, claim a local intent before network dispatch, read the authenticated owner's cart, validate target and send one mutation. Observed-state verification may poll unchanged same-cart state within a bounded budget. Error or uncertain attribution produces unknown, not an automatic compensating mutation. See [cart operations](cart-operations.md).

## State and concurrency

- HTTP: sessions live in a Map, expire after one hour of inactivity, cap 128. The negotiated protocol and capability mode belong to the session.
- A maximum of eight HTTP tool calls can execute at once, with one write globally per process. Setup POST excludes tools and tools exclude setup POST. Ping/list/session operations do not take a tool slot.
- Auth proof cache holds one positive credential-bound value; failures are not cached as success.
- Cart intent guard caps at 64 entries, never evicts an in-flight intent, and evicts an oldest terminal entry on capacity. It is local to this process and does not provide distributed idempotency.
- Stdio is a trusted subprocess with its own process state; HTTP mode/write flags do not apply. No cross-process lock.

## Time and size boundaries

| Operation | Upstream deadline budget |
| --- | --- |
| Guest detail / account read | 25 s |
| Guest search | Two requests, up to 50 s |
| Cold account HTTP search | Proof plus search, up to about 75 s |
| Cart mutation | Pre-read 25 s + one mutation 25 s + post-read phase 25 s |
| Post-read | Up to four observations; shared 25 s including 1/2/4 s delays |
| Catalog/account/cart response | 2 MiB streamed cap |
| HTTP body / stdio frame | 64 KiB |
| Setup form / CLI input | 16 KiB |

Budgets describe upstream stages, not guaranteed end-to-end deadlines; filesystem work, proxy delays and client overhead are extra. Node HTTP requestTimeout governs reception, not a tool cancellation SLA. Client disconnect or session deletion does not roll back an in-flight mutation.

## Trust boundaries

Inputs are validated before forwarding to a fixed upstream origin. Owner-bound cart ID is not accepted from a caller. The credential is stored locally; setup is an administrative operation, not a tool. Tool responses use text blocks and contain account data only when requested by authorized clients. Upstream error text and product content are untrusted data.

The instance does not implement user-level permissions, OAuth, GET SSE, resources, prompts, automatic token refresh, checkout, metrics or persistent idempotency. See [security](security.md) and [configuration](configuration.md).

## Evidence boundary

The [release readiness record](release-readiness.md) separates deployed observations from synthetic regression and static discovery. Do not infer upstream semantics solely from GraphQL operation names or a single successful request.
