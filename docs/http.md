# HTTP deployment

Copy compose.example.yml to compose.yml and .env.example to .env. Replace both
secrets with independent random values. Set MCP_SETUP_ORIGIN to the exact HTTPS
origin of the reverse proxy. Keep the service private and restrict /setup to
administrators. Do not send credentials over plaintext remote HTTP.

Run docker compose up -d. Open /setup if credentials are missing or rejected.
The form uses the existing CAPTCHA-aware setup routine, saves only the token
and store, and disappears after a successful credential proof. Network failures
do not reopen setup. A store code is currently required at login: account-default
store discovery is not proven. Catalog calls in account mode use the verified
credential store. Browse mode requires MM_STORE_CODE and exposes only catalog tools.

Connect MCP clients to /mcp using Authorization: Bearer <MCP_AUTH_TOKEN>.
POST accepts JSON responses; GET SSE is not supported. Sessions expire after
one hour of inactivity. Ping, discovery and session traffic are independent of tool execution. Up to eight tools may execute concurrently; only one cart write at a time across sessions, and credential setup excludes tool calls. Overloaded calls receive HTTP 503 with Retry-After; never automatically retry mutations. Set client/proxy timeouts above 120 seconds.

Health: /healthz is liveness; /readyz checks account proof or browse configuration. Positive account proof is cached for at most 15 seconds, keyed to the locally revalidated credential; concurrent probes coalesce. Setup POST forces fresh proof and invalidates the cache. Catalog uses the verified store per call, without changing process environment; it remains guest-priced. Account/cart tools retain their own live credential checks. Cart writes remain disabled unless MCP_ALLOW_WRITES=true. Setup failures return fixed safe codes; exact Origin and setup token are still mandatory.

GHCR workflow builds amd64 and arm64 after tests. Package visibility must be
set separately in GitHub package settings. No license change is implied.
