# Testing and verification

## Run the offline suite

```sh
npm test
node scripts/consumer-acceptance.mjs
```

Requires Node 22+. GitHub Actions runs Node 22 and 24. The eleven npm test suites
use synthetic responses and local processes; the two optional anonymous parse
checks in account.test.mjs are deliberately disabled by npm test. A skipped
live check is not a pass. The scripts and CI logs are authoritative for counts.

| Suite | Coverage |
| --- | --- |
| auth-setup.test.mjs | Input, CAPTCHA/config, sign-in/proof, storage permissions and atomicity |
| stdio.test.mjs | Framing, metadata, schemas, IDs, bounds and error handling |
| catalog.test.mjs | Guest search/detail, enrichment, identity and pricing projection |
| account.test.mjs | Account/store proof, cart/address projection and errors |
| account-live.test.mjs | Synthetic account runner and timeout handling |
| catalog-live.test.mjs | Synthetic catalog runner and projection assertions |
| cart.test.mjs | Validation, single dispatch, bounded delayed reads, ambiguity, concurrent changes, guard and identity |
| cart-live.test.mjs | Synthetic operator-gate approval, exact increment and failure handling |
| http.test.mjs | Real local HTTP setup rejection, origin, token, session and write gating |
| http-cart.test.mjs | Real local HTTP ambiguous cart outcome and duplicate result |
| http-hardening.test.mjs | Real local HTTP cache coalescing/rotation and concurrency exclusion |

Scripts are under scripts/. The separate consumer-acceptance runner exercises
a real stdio child against a loopback HTTP fixture; it is read-only. See
[consumer acceptance](consumer-acceptance.md).

## Test design

- Use only synthetic SKU, address, UID, token and account fixtures in public tests.
- Assert exact upstream request sequence, no unapproved write, no extra dispatch,
  and observed-state semantics. A mock that blindly returns the expected answer
  cannot independently prove real upstream behavior.
- For HTTP changes use real loopback transport and independent sessions. Test
  mode gating, Origin/bearer, session invalidation, overload, and credential
  replacement without exposing real data.
- For cart changes assert missing/false confirmation sends zero requests,
  a dispatched invocation sends exactly one mutation, retries are read-only,
  and timeouts/partial results cannot silently become applied.

## Operator-only live gates

These are separate from npm test. Never put actual account tokens, approvals or
private cart fixtures in CI. A live read is evidence for the specific store,
credential and observation time; it is not certification of all cases.

| Command | Real endpoint effect |
| --- | --- |
| MM_STORE_CODE=ACTUAL_STORE npm run live | Guest catalog reads |
| npm run live:parse | Anonymous parse probes |
| MM_STORE_CODE=ACTUAL_STORE npm run live:account | Account/store/cart reads using configured credential |
| npm run proof:cart | Anonymous cart document parse probes; no mutations |
| node scripts/consumer-acceptance.mjs --live-readonly | Read-only consumer walk with configured store and credential |
| npm run live:cart | One real add only with all approvals below |

Before the cart gate, read and record the baseline privately. Use an explicitly
approved disposable test cart and obtain approval for the exact SKU and quantity.
The four environment variables must be set explicitly for that invocation:

```sh
MM_MCP_LIVE=1 \
MM_CART_WRITE_APPROVED=i_understand_this_changes_the_cart \
MM_LIVE_SKU=APPROVED_EXACT_SKU \
MM_LIVE_QTY=1 \
npm run live:cart
```

Replace the illustrative SKU and quantity with the actual operator-approved values.
The gate refuses without all required variables. It sends one add, compares
independent pre/post observations, and does not automatically remove anything.
Any cleanup is a separate approved mutation. It does not exercise update/remove.
Do not run it merely to check liveness or benchmark resources.

A lost response or ambiguous effect is never permission to replay. Use the
[cart operations runbook](cart-operations.md).

## Timeout interpretation

Upstream catalog/account/cart requests have a 25-second budget each; search uses
two requests, and cart writes use up to 75 seconds including post-read backoff.
The stdio harness defaults to 30 seconds per call, accepts a bounded override
and uses 80 seconds for its one live cart write. A harness timeout is not proof
of backend failure. HTTP clients/proxies should allow above 120 seconds.

## Release acceptance

See [operations](operations.md#smoke-test) for a production read-only smoke test
and [release readiness](release-readiness.md) for the evidence ledger. CI tests
do not certify live behavior, and a live smoke does not replace negative/failure
regression. Record the exact revision tested, transport, scope, outcome and
remaining gaps, without any private data. No external endpoint is required
to review or merge a normal public PR.
