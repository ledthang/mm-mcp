# Account setup and credential lifecycle

Use account mode only with your own authorized MM account. Browse mode needs no upstream credential.

## Three separate secrets

| Secret | Purpose | Storage |
| --- | --- | --- |
| MCP_AUTH_TOKEN | Authorize MCP clients to this instance | Server .env and trusted client secret storage |
| MCP_SETUP_TOKEN | Authorize administrator setup form submissions | Server .env and administrator |
| Upstream MM bearer | Prove MM account/store to the MM endpoint | Private credential file; never an MCP client config |

Your MM password is only a login input. It is not stored in the credential file, nor accepted as an MCP tool argument. Do not send any of these secrets to chat, issue trackers or application logs.

## Web setup (HTTP)

1. Deploy in account mode with a nonempty setup token and exact HTTPS MCP_SETUP_ORIGIN.
2. Confirm the administrator network can reach /setup through the reverse proxy.
3. Enter email, password, and MCP_SETUP_TOKEN. To supply a store override, open **Advanced options**. The server validates origin and token before upstream proof/login.
4. A successful form response includes status AUTH_SAVED and a ready boolean. If ready=false, verify readiness later with a fresh read; the file has been written but current proof is unavailable.
5. Confirm /readyz and mm_auth_status. A valid account hides the setup page; this is expected.
6. Restrict setup at the proxy or remove the setup token and recreate the container when not needed.

Leave store blank to use the storefront sign-in default (`b2c_10010_vi`), or enter a store code to override it. The default is only a bootstrap header, never a fallback account store. After sign-in, setup uses the account store view returned by MM if present, and verifies it with the new bearer before saving. If MM returns no store view, setup verifies the manually supplied code instead. An invalid or unverified returned store is not saved. Browse mode still requires a manually configured store. Setup does not guess a default store or infer one from an address.

## Operator CLI (native stdio)

Node.js 22+; run from the repository directory. The CLI accepts exactly one JSON object on stdin with email and password strings and an optional store string, no CLI arguments. A safe interactive example uses Python standard library; prompts complete before the CLI's ten-second stdin deadline:

```sh
python3 - <<'PY'
import getpass
import json
import subprocess

data = {key: getpass.getpass(key + ": ") for key in ("email", "password")}
store = input("Store code (optional): ").strip()
if store:
    data["store"] = store
result = subprocess.run(
    ["node", "scripts/auth-setup.mjs"],
    input=json.dumps(data), capture_output=True, text=True
)
print(result.stdout.strip() or result.stderr.strip())
raise SystemExit(result.returncode)
PY
```

This performs a real login. Run it only with authorization. Never embed real passwords in shell examples or process arguments.

## What setup does

- Reads the upstream reCAPTCHA configuration. Unknown configuration or an enabled CUSTOMER_LOGIN challenge blocks login.
- Makes one sign-in attempt, then proves the returned bearer is a Customer and the resolved store matches the upstream store config.
- Writes only authorization and store to the credential file through a private temporary file and atomic rename. No cookies are retained and no automatic refresh is implemented.

HTTP and CLI reuse the same routine. Setup failure does not justify bypassing an upstream CAPTCHA or security control.

## Credential file and permissions

Container default: /data/auth.json. Native default: MM_AUTH_FILE, otherwise XDG_DATA_HOME/mm-mcp/auth.json, otherwise ~/.local/share/mm-mcp/auth.json.

The immediate parent must be a non-symlink directory owned by the runtime user, mode 0700. Existing target must be an owned regular file, mode 0600. Ancestor paths are checked for real directories, not for all ancestor ownership/modes; protect the entire path with your OS permissions. The setup routine checks path identities before rename, but cannot defend against an attacker with equivalent OS-user access.

Use a named volume by default. If mounting a host directory, determine the image's actual runtime UID/GID before creating/changing ownership; do not use chmod 777. For inspection without revealing credentials:

```sh
docker compose exec -T mm-mcp sh -c 'id; ls -ld /data; if [ -e /data/auth.json ]; then ls -l /data/auth.json; fi'
```

Do not cat the file. Do not commit it. Backups must be encrypted or otherwise protected as account credentials.

## Expiry, account changes and recovery

- Account/cart calls load the credential on each call. HTTP catalog preflight/readiness uses a short positive proof cache tied to that credential.
- REQUIRES_LOGIN is the action signal for missing/invalid/rejected credential. Upstream unavailability is not proof of expiry.
- If a valid credential stops working, pause writes and resolve any outstanding unknown outcome before re-login. Use setup again when it is available. No automatic refresh.
- For deliberate account/store changes, stop the instance and isolate the old credential volume. Configure a fresh instance/volume for the new trust boundary. Do not share a credential file across instances or rotate the account under an active write.
- Changing the MCP bearer or setup token requires service recreation; reconnect clients. Changing the MCP bearer does not revoke the upstream account token. Use upstream account controls for revocation when appropriate.

Setup errors include a fixed status and safe next step. For an origin error, reopen `/setup` at the exact configured origin. For a token error, use `MCP_SETUP_TOKEN`, not the MCP client token. A sign-in error does not expose MM’s response or confirm whether the account exists.

If setup fails, see [HTTP troubleshooting](http.md#5-failure-guide) and [operations](operations.md). Historical login/refresh research is in [auth lifecycle evidence](auth-lifecycle-contract.md); cookie-based refresh observed there is not a shipped feature.
