# Private HTTP deployment

This guide assumes Docker Compose v2 and a trusted, single-account deployment. The container serves HTTP internally; provide TLS at a private reverse proxy. For native Node deployment see [clients](clients.md).

## 1. Install and configure

Follow the [README quick start](../README.md#quick-start). The example Compose service runs as the image's node user, uses a read-only root filesystem, drops all Linux capabilities, disables new privileges, and mounts a named volume at /data. The host port defaults to 127.0.0.1:3000.

Do not expose the container port directly to the internet. If port 3000 is already in use, change the host-side mapping and proxy target together. When the reverse proxy itself runs in Docker, use a private shared network and point it at the service's container port instead of the proxy container's loopback; do not open the port to all host interfaces merely to connect it.

Generate and store two independent secrets. See [configuration](configuration.md). Restrict .env and deployment access to administrators; Docker access is equivalent to access to the bearer and account credential. Do not set MCP_ALLOW_WRITES=true during initial bootstrap.

## 2. Reverse proxy

The proxy must preserve the exact /mcp path, Authorization, Origin, Accept, Content-Type, Mcp-Session-Id and MCP-Protocol-Version headers in both directions where applicable. Set timeout margins above 120 seconds and turn off retries that can replay POST.

Example Nginx location excerpt, for a proxy running directly on the Docker host. This is not a complete TLS or access-control configuration. Install your own certificates, network allowlist or equivalent authenticated private access **before** exposing these locations.

```nginx
location = /mcp {
    proxy_pass http://127.0.0.1:3000;
    proxy_http_version 1.1;
    proxy_set_header Host $host;
    proxy_set_header X-Forwarded-Proto $scheme;
    proxy_read_timeout 180s;
    proxy_send_timeout 180s;
    proxy_next_upstream off;
    proxy_buffering off;
    client_max_body_size 64k;
}
location = /setup {
    # ADMINISTRATOR NETWORK ONLY — enforce access here.
    proxy_pass http://127.0.0.1:3000;
    proxy_set_header Host $host;
    proxy_set_header X-Forwarded-Proto $scheme;
    proxy_read_timeout 180s;
}
location = /setup/login {
    # SAME ADMINISTRATOR ACCESS POLICY AS /setup.
    proxy_pass http://127.0.0.1:3000;
    proxy_set_header Host $host;
    proxy_set_header X-Forwarded-Proto $scheme;
    proxy_read_timeout 180s;
    proxy_next_upstream off;
    client_max_body_size 16k;
}
```

The comments do not enforce access themselves. Use a deny-by-default virtual host/firewall or real proxy ACL. Do not publish health/setup paths merely to make a public health checker work. Avoid logging Authorization, request bodies, query variables, session IDs or upstream responses. Do not rewrite Origin to a trusted value: the setup POST comparison is an independent CSRF control.

For Nginx Proxy Manager or another proxy UI, apply equivalent behavior and access restrictions; the excerpt above is not a drop-in custom configuration for every UI.

## 3. Bootstrap

```sh
docker compose pull
docker compose up -d
docker compose ps
curl -fsS http://127.0.0.1:3000/healthz
```

Account mode: open /setup through the configured private HTTPS origin. On success, check /readyz and mm_auth_status. Browse mode: configure the actual MM_STORE_CODE; /setup is disabled.

Setup may return AUTH_SAVED with ready=false if the subsequent proof fails. This means credentials were stored, not that account readiness was established. Do not delete or overwrite a credential because upstream is temporarily unavailable.

Once setup succeeds, restrict or disable the setup route at the proxy. If disabling via MCP_SETUP_TOKEN, recreate the service and retain a documented recovery procedure.

## 4. Connect and verify

MCP URL: https://your-mcp.example.com/mcp. Configure static Authorization: Bearer with MCP_AUTH_TOKEN. The service does not implement OAuth discovery, Dynamic Client Registration, browser CORS preflight, GET SSE, or mTLS internally. The remote client must support JSON responses over Streamable HTTP and store session headers.

Expected tools: browse=2, account default=7, account write-enabled=10. A successful initialize/list is not upstream readiness; do the [read-only smoke test](operations.md#smoke-test).

## 5. Failure guide

| Symptom | Diagnose |
| --- | --- |
| /healthz unreachable | Container state, port mapping, proxy target and network |
| /healthz 200, /readyz 503 | Missing/rejected credential, proof outage, setup busy or malformed browse store |
| /setup 404 | Browse mode, setup token unset, or credential already works |
| Setup 403 ORIGIN_REJECTED | Compare browser origin to MCP_SETUP_ORIGIN exactly |
| Setup 403 SETUP_TOKEN_REJECTED | Independent setup secret; not the MCP token |
| Setup 429 | Per-process login attempt rate limit; do not loop |
| Setup AUTH_PROOF_UNAVAILABLE | Upstream cannot prove login state; do not reset blindly |
| Setup CHALLENGE_REQUIRED | Upstream requires CAPTCHA; no bypass is implemented |
| Setup STORAGE_UNSAFE / STORAGE_FAILED | Check mounted directory and credential ownership/modes |
| MCP 401 | Static bearer missing/wrong, or proxy dropped Authorization |
| OAuth DCR 404 | Configure static bearer transport, not OAuth |
| MCP 403 | Unexpected Origin; configure exact MCP_ALLOWED_ORIGIN only if required |
| MCP 406 | Client must accept application/json and text/event-stream |
| MCP 404 after restart | Session no longer exists; initialize again, do not replay writes |
| MCP 503 BUSY / SESSION_LIMIT | Bounded tool or session capacity; reduce concurrency |
| Gateway timeout on write | Outcome unknown, independently read and reconcile |

See [setup](setup.md), [clients](clients.md) and [operations](operations.md) for detailed recovery. Rollback restores an approved previous image digest while preserving the credential volume.
