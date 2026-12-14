# Configuration reference

The server reads process environment at startup except where noted. For Docker, set values in a private .env file referenced by compose.yml. Apply configuration changes by recreating the service, not by merely restarting an existing container. Reinitialize MCP clients afterward.

## Runtime variables

| Name | Applies to | Default / behavior |
| --- | --- | --- |
| MCP_MODE | HTTP | account unless exactly browse. Use only account or browse. |
| MCP_AUTH_TOKEN | HTTP | Required, nonempty. Static bearer for every /mcp request, even browse mode. |
| MCP_SETUP_TOKEN | HTTP | Unset disables setup. Use an independent random secret. |
| MCP_SETUP_ORIGIN | HTTP setup | Unset means setup POST is rejected. Exact browser origin including scheme and nondefault port, no path. |
| MCP_ALLOWED_ORIGIN | HTTP MCP | Unset rejects any request carrying Origin; absent Origin is allowed with a valid bearer. If set, one exact origin. Not CORS preflight support. |
| MCP_ALLOW_WRITES | HTTP | Disabled unless exactly true; ignored in browse mode. |
| MCP_HOST | HTTP | 127.0.0.1 for native run; image sets 0.0.0.0 inside container. |
| MCP_PORT | HTTP | 3000 |
| MM_STORE_CODE | Browse HTTP / guest stdio | No fallback. b2c_ + 1–8 decimal digits + _vi. Account HTTP ignores this for catalog and uses proved credential store. |
| MM_AUTH_FILE | Account/cart | Explicit credential path; image sets /data/auth.json. |
| XDG_DATA_HOME | Native credential default | If MM_AUTH_FILE is absent, resolves to XDG_DATA_HOME/mm-mcp/auth.json or ~/.local/share/mm-mcp/auth.json. |

MCP_* settings are HTTP-specific; stdio exposes ten tools regardless of HTTP write flag. Avoid using stdio with an untrusted client. No upstream URL override, automatic store discovery, proxy configuration, OAuth, or automatic token refresh setting is implemented.

## Example profiles

Use generated secrets in place of the illustrative values. Keep .env mode 0600 and out of source control.

Account, read-only:

```dotenv
MCP_MODE=account
MCP_AUTH_TOKEN=REPLACE_WITH_RANDOM_SECRET
MCP_SETUP_TOKEN=REPLACE_WITH_DIFFERENT_RANDOM_SECRET
MCP_SETUP_ORIGIN=https://your-mcp.example.com
MCP_ALLOW_WRITES=false
```

Browse, no login:

```dotenv
MCP_MODE=browse
MCP_AUTH_TOKEN=REPLACE_WITH_RANDOM_SECRET
MM_STORE_CODE=b2c_12345_vi
MCP_ALLOW_WRITES=false
```

The store above is a synthetic placeholder; use the actual store, never assume the example is valid. Browse readiness validates format only, not upstream availability.

Account with writes: change MCP_ALLOW_WRITES to true only after the operator approves that deployment's capability. All clients holding that instance's MCP bearer receive the same permissions; there is no per-client write role.

## Fixed limits

| Limit | Value |
| --- | --- |
| Active HTTP tools | 8 per process; at most 1 cart writer |
| Session lifetime/cap | 1 hour inactivity; 128 sessions |
| Positive readiness/catalog proof cache | 15 seconds; credential-bound |
| Setup login rate limit | 30 seconds between admitted attempts, per process |
| HTTP JSON body | 64 KiB |
| Setup form / CLI input | 16 KiB |
| Upstream response cap (catalog/account/cart) | 2 MiB |
| Upstream request deadline | 25 seconds |
| Cart post-read phase | 25 seconds total, at most 4 observations |
| Cart intent guard | 64 entries; in-process, oldest terminal entry evicted on capacity |
| Node HTTP request receive timeout | 120 seconds; not an overall tool execution deadline |

These limits are implementation constants, not configurable tuning knobs. Setup CLI stdin and each setup upstream request have a separate 10-second deadline; setup upstream response bodies are capped at 16 KiB. See [operations](operations.md) for timeouts and capacity planning.

## Test-only settings

MM_LIVE_PARSE, MM_MCP_LIVE, MM_CART_WRITE_APPROVED, MM_LIVE_SKU and MM_LIVE_QTY belong to opt-in test runners. Never set live-write approval globally in production. See [testing](testing.md).
