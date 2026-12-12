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
one hour of inactivity. Concurrent calls can receive 503; never automatically
retry mutations. Set client/proxy timeouts above 120 seconds.

Health: /healthz is liveness; /readyz checks upstream account proof or browse
configuration. Cart writes remain disabled unless MCP_ALLOW_WRITES=true and
remain unverified against production.

GHCR workflow builds amd64 and arm64 after tests. Package visibility must be
set separately in GitHub package settings. No license change is implied.
