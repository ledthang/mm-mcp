# MCP client integration

## Choose a transport

| | HTTP | stdio |
| --- | --- | --- |
| Intended use | Private remote clients, MCPHub | Trusted local client/subprocess |
| Authentication | Static bearer at /mcp | Local process and filesystem trust |
| Tools | 2 / 7 / 10 based on mode | Always 10, confirm-gated writes |
| Protocol | 2025-03-26, 2025-06-18, 2025-11-25 negotiation | 2024-11-05 |
| Sessions | In-memory, 1 hour inactivity | Process lifetime |
| Results | JSON response, no GET SSE | Newline JSON-RPC |

Client support varies. MCPHub has scoped live evidence; a generic config example is not certification of every MCP client.

## MCPHub

Add a Streamable HTTP server with URL https://your-mcp.example.com/mcp and Authorization header Bearer followed by the MCP_AUTH_TOKEN. Do not choose OAuth/DCR. Use the client's private secret configuration, not a public config. Refresh discovered tools after a mode change or server restart. Verify the count and call read-only tools first.

If the client insists on OAuth registration, returns a DCR HTTP 404, cannot retain session headers or only supports SSE, that configuration is incompatible. Do not disable authentication to make it connect.

### Verify discovery refresh in a disposable MCPHub instance

Use an isolated, synthetic MM MCP deployment and record the MCPHub version. Never call cart write tools during this check.

1. Connect MCPHub to MM MCP in account mode with writes enabled. List tools through the hub: expect ten, including the three cart writes. Save the seven read tool names and input schemas.
2. Restart MM MCP with `MCP_ALLOW_WRITES=false`, keeping account mode and the endpoint unchanged.
3. Reload the server connection in MCPHub. Open a fresh MCP session through the hub and list tools again. Expect exactly the seven original read tools with unchanged schemas and no cart write tools. Compare the tool list returned to the client, not only the management UI count.
4. Record pass/fail and remove the disposable connection. If stale write tools remain, do not use the hub for writes. Reconnecting the raw HTTP client is tested separately and does not prove that a given MCPHub version refreshes its cache.

## Raw HTTP contract

POST /mcp requires Content-Type application/json and an Accept value including both application/json and text/event-stream. Initialize sends a JSON-RPC request with protocolVersion, clientInfo and capabilities. Capture Mcp-Session-Id from the response; send it with every subsequent call and the negotiated MCP-Protocol-Version. Send notifications/initialized after initialize (no id; expected HTTP 202). DELETE with the session id closes it. GET /mcp is unsupported (405).

Session IDs are not credentials; bearer remains required on every request. Treat both as private. There is no JSON-RPC batch support, server-initiated streaming or notification-based cancellation. Notifications are accepted without a response and do not cancel a cart operation. A client disconnect is not a rollback.

## Read-only protocol example (Python standard library)

Run this from a trusted operator terminal, not in CI against a real account. Set MCP_URL to the private HTTPS endpoint. The secret is prompted without echo and not placed in process arguments; redirects are refused. This example initializes, lists tools, pings and closes the session; it never calls a write. Use an explicit trusted CA configuration for a private CA rather than disabling certificate verification.

```python
import getpass
import json
import os
import urllib.request

url = os.environ["MCP_URL"]  # e.g. https://your-mcp.example.com/mcp
if not url.startswith("https://"):
    raise ValueError("Use the private HTTPS endpoint")

class NoRedirect(urllib.request.HTTPRedirectHandler):
    def redirect_request(self, req, fp, code, msg, hdrs, newurl):
        return None

opener = urllib.request.build_opener(NoRedirect())
headers = {
    "Authorization": "Bearer " + getpass.getpass("MCP token: "),
    "Content-Type": "application/json",
    "Accept": "application/json, text/event-stream",
}

def request(method, payload=None):
    body = None if payload is None else json.dumps(payload).encode()
    req = urllib.request.Request(url, data=body, headers=headers, method=method)
    with opener.open(req, timeout=150) as resp:
        raw = resp.read()
        return resp.headers, json.loads(raw) if raw else None

def rpc(method, params, request_id):
    result_headers, frame = request("POST", {
        "jsonrpc": "2.0", "id": request_id, "method": method, "params": params
    })
    if frame is None or "error" in frame:
        raise RuntimeError("JSON-RPC request failed")
    return result_headers, frame["result"]

response_headers, init = rpc("initialize", {
    "protocolVersion": "2025-06-18",
    "clientInfo": {"name": "manual-smoke", "version": "1"},
    "capabilities": {},
}, 1)
headers["Mcp-Session-Id"] = response_headers["Mcp-Session-Id"]
headers["MCP-Protocol-Version"] = init["protocolVersion"]
try:
    request("POST", {"jsonrpc": "2.0", "method": "notifications/initialized"})
    _, listed = rpc("tools/list", {}, 2)
    print("Tools:", len(listed["tools"]))
    print("Names:", ", ".join(t["name"] for t in listed["tools"]))
    rpc("ping", {}, 3)
    print("Ping OK")
finally:
    request("DELETE")
```

For an upstream read, use rpc("tools/call", {"name": "mm_search_products", "arguments": {"query": "milk", "page_size": 10}}, 4) before deleting the session. Interpret the tool result as described below. The example is illustrative and requires a configured endpoint.

## Decode tool results correctly

The server has three separate outcome layers:

1. HTTP status: authentication, origin, media type, session, overload or transport status.
2. JSON-RPC error: protocol/method/argument envelope failure.
3. Tool result: one text content block, optionally isError:true. Successful reads encode JSON inside content[0].text; failed reads use a fixed code plus optional detail. Cart reports encode JSON even for pre-dispatch failures.

For writes, a normal MCP result means the server returned a report, not that the change succeeded. Inspect verdict, dispatched, mutation_count and duplicate_intent. See [cart operations](cart-operations.md). A missing/malformed report after dispatch must be treated as unknown.

Use params._meta only as an object; accepted metadata is ignored. Do not send arbitrary additional arguments or invent a cart ID.

## Native HTTP (without Docker)

Run node src/http.mjs with the variables from [configuration](configuration.md) exported by your private service manager or environment file. The default bind is 127.0.0.1:3000; keep it private and use a reverse proxy for remote TLS. Use a dedicated unprivileged OS account and protected MM_AUTH_FILE. Docker-only defaults such as /data/auth.json do not apply to native execution.

## Local stdio

Install Node.js 22+, clone repository, use absolute paths and the actual store code. Generic client config:

```json
{
  "mcpServers": {
    "mm-mcp": {
      "command": "node",
      "args": ["/absolute/path/to/mm-mcp/src/server.mjs"],
      "env": {
        "MM_STORE_CODE": "b2c_12345_vi",
        "MM_AUTH_FILE": "/absolute/private/path/auth.json"
      }
    }
  }
}
```

The store and file path are placeholders. Use node directly, not npm start; npm emits a banner on stdout, which would corrupt JSON-RPC framing. Configure the credential with [operator setup](setup.md). Stdio has no HTTP authentication, setup UI, mode restriction, or write-enable flag. Protect it with OS-level access and client trust; prefer HTTP read-only mode if you require a server-side write capability restriction.

## Timeouts

Use at least 120 seconds plus proxy margin (150–180 seconds is a reasonable starting configuration, not a performance SLA). Cold account catalog search can require proof plus two catalog reads. One cart write may require pre-read, mutation and bounded post-read polling. Never configure a general retry middleware that automatically resends tools/call POSTs after timeout or disconnect.
