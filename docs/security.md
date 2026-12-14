# Security model

## Supported deployment boundary

One private instance maps to one upstream account. Every holder of the instance's MCP bearer has the same capability set and, in account mode, can access the same account/address/cart data. There is no per-user or per-tool authorization, tenant isolation, account switching, OAuth server, public API rate limiting or audit log. Use separate instances, credentials and network boundaries for independent trust domains. Avoid multiple writers for one account.

## Controls and limits

| Threat | Implemented control | Operator responsibility |
| --- | --- | --- |
| Unauthorized MCP access | Static bearer comparison; optional exact Origin check | TLS, private network, rotate secrets, never expose endpoint publicly |
| Setup cross-origin request | Exact Origin + independent setup token, form limit, login rate limit | Restrict both setup routes to administrator network; preserve real Origin |
| Credential disclosure | Local private auth file, no password persistence, no cookie jar | Protect .env, Docker socket, volumes, backups, client configuration |
| Cross-cart targeting | Owner-bound cart resolution, no caller cart ID | One account per instance, no unsafe sharing |
| Duplicate cart dispatch | Confirmation, local intent guard, one HTTP writer, no retry | Do not replay after timeout; reconcile external changes |
| Resource exhaustion | Body limits, upstream deadlines, bounded tools and sessions | Proxy/network admission control, host limits and monitoring |
| Upstream response trust | Strict projections and validation of key fields | Treat product names, promotion data and error messages as untrusted data |

TLS termination and network authorization are external deployment responsibilities. Origin is not authentication and is not mandatory for non-browser MCP clients. The unauthenticated health endpoints and setup discovery must stay inside the intended network boundary. The per-process setup rate limit is not a general brute-force or DoS defense.

## Data handling

Catalog data is guest-context; account tools expose saved address data and cart contents to authorized clients. Tool results, identifiers, shopping activity and raw upstream error messages may be sensitive. Do not forward them to untrusted services or logs. Use synthetic values in public issues and tests. Do not copy passwords, tokens, cookies, request bodies or session IDs into diagnostics.

The container image runs non-root, the example deployment drops capabilities and uses read-only root, but the credential volume is intentionally writable. Anyone with host root, Docker access or equivalent container user privileges can access secrets. Filesystem checks are not a sandbox against same-user or host-level attackers.

## Secret incident

1. Isolate the endpoint; disable writes or stop the service. Preserve private evidence without exposing secrets.
2. Resolve any outstanding unknown cart outcome through an independent trusted read.
3. Rotate the MCP bearer and setup token, recreate the service and reconnect approved clients.
4. If the upstream MM bearer/password may have leaked, use upstream account controls to revoke/rotate as appropriate and set up a fresh credential. Rotating MCP_AUTH_TOKEN alone does not revoke upstream authentication.
5. Inspect cart/account activity in the official service. Do not assume the MCP server can identify the actor or undo external actions.

Report suspected vulnerabilities privately to the maintainer via an available private contact method. Do not open a public issue containing exploitable secret material. No security audit certification is claimed.
