# Cart operations — consumer safety contract

This server changes a real cart. Enable writes only for a trusted client and obtain operator confirmation for the exact item and quantity. There is no checkout, order, bulk clear or address write.

## Recommended workflow

1. Search products and resolve the exact SKU using detail from the same store. Do not infer pack size, unit conversion or quantity step from a name.
2. Read mm_get_cart; distinguish line UID from SKU. Confirm the intended change and expected quantity with the operator. Do not automatically change unrelated lines.
3. Call exactly one confirmed write. For update/remove, pass the exact item_uid from the current cart. Do not pass cart ID, row index or guessed UID.
4. Parse the report. Re-read the cart if freshness matters, even after applied.
5. Stop on ambiguity, partial effects, cart identity change or unexpected concurrent activity. No automatic compensation or retry.

Synthetic tool arguments (illustrative, not an instruction to execute):

```json
{"sku":"SYNTHETIC_SKU","quantity":1,"confirm":true}
```

```json
{"item_uid":"SYNTHETIC_LINE_UID","quantity":2,"confirm":true}
```

```json
{"item_uid":"SYNTHETIC_LINE_UID","confirm":true}
```

These correspond to mm_add_to_cart, mm_update_cart_item and mm_remove_cart_item respectively. Quantity must be a positive finite number; fractions are preserved, not guaranteed accepted. Zero is not removal. Invalid/missing confirmation is refused before any network call; it does not return a live pre-state. Use mm_get_cart for preview.

## Server execution

```text
validate → load auth → claim local intent → owner-bound pre-read
       → dispatch exactly one mutation → immediate post-read
       → if clean + unchanged + same cart: bounded additional reads
       → report applied / rejected / unknown
```

Additional reads occur after 1, 2 and 4 seconds if budget permits, at most four total post-read attempts including the first. All observations and delays share 25 seconds. Polling stops on upstream mutation errors, changed state, changed cart identity or read error. No mutation is retried or retargeted.

## Meaning of report fields

| Field | Meaning |
| --- | --- |
| verdict | Business outcome, not HTTP/MCP success |
| dispatched | This invocation attempted the upstream mutation |
| mutation_count | 0 or 1; count of dispatch attempts, not backend commits |
| duplicate_intent | Existing local guard record; no new dispatch |
| prior | Historical result if duplicate; not current state |
| pre_state / post_state | Observed snapshots; can be absent/null on failures |
| post_read_attempts | Number of attempted post observations when available |
| concurrent_line_change | Other line UID/SKU/quantity changed; ambiguous attribution |
| errors | Upstream operation errors when available; handle as untrusted data |
| next_step | Human-oriented suggestion, not permission to retry |

Applied add requires exact aggregate SKU quantity increment and no unrelated line change. Update reports matches_absolute and matches_delta: one observed live update matched absolute, but the implementation can accept either matching interpretation. A caller requiring an absolute target must verify quantity_observed and matches_absolute before declaring success. A matching removal is observed absence of the UID, not proof of causality.

## Decision table

| Observation | Meaning | Action |
| --- | --- | --- |
| applied, dispatched=true, mutation_count=1 | State consistent with intent | Verify target; no replay |
| rejected, dispatched=false, mutation_count=0 | No mutation attempted | Fix input/auth/confirmation, read current state, obtain new approval if needed |
| rejected, dispatched=true | Errors plus unchanged observed cart | Read/reconcile before considering a new intent |
| unknown, dispatched=true | Could already be applied | Stop and independently read |
| duplicate_intent=true, dispatched=false | Prior or in-flight intent exists | Read live; never count it as another success |
| HTTP error, timeout, dropped connection, invalid/missing report | Delivery/outcome not reliably known | Treat as unknown unless non-dispatch is independently established |

A tool result can be normal MCP content even when verdict=unknown or rejected after dispatch. isError is not a reliable business success test.

## Local duplicate protection limitations

The in-process guard binds exact tool/intent to credential digest and store. At most 64 entries are retained; terminal entries can be evicted. Repeating the same add SKU/quantity can be treated as a duplicate even if the operator intended an additional purchase. There is no explicit idempotency key, TTL or force override. Do not change arguments, restart the server or rotate credentials merely to bypass an ambiguous guard record. Re-read, reconcile and use an appropriate independently confirmed action.

HTTP serializes cart writers in one process, but another browser, independent server or restarted process can change the cart. Do not run multiple active instances against the same account for writes. Neither guard nor polling proves exactly-once delivery.

## Unverified cases

Quantity step/min/max, merge-vs-new-line, all product subtypes, promotions, stock counts, selected address, payable prices and checkout are not established. Upstream may also apply external changes between observations. See [release readiness](release-readiness.md).
