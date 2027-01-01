# Expense accounting

Use `calculateOrder` and `deliveredLine` in `backend/src/domain/accounting.ts` for the accounting rules. They are pure functions. The importer recomputes the order summary from persisted evidence inside its transaction.

## Money representation

All supported amounts are INR. Store paise as SQLite signed 64-bit integers and compute with JavaScript `bigint`. SQLite checks integer storage and non-negative amounts except for signed adjustments. Use `sumPaise` for exact sums in memory, including totals beyond the JavaScript safe integer limit. A null operand makes the sum unknown. Use `checkInt64` before storing an aggregate. An out-of-range result aborts the import. Avoid converting paise to floating point or relying on unbounded SQLite sums.

`parseINR` accepts rupees with optional ₹ or INR, valid Indian grouping or ungrouped digits, and up to two decimal places. It rejects malformed values and never rounds. For example, ₹1,292.25 is 129225 paise. `formatINR` formats signed integer paise with Indian grouping and two fractional digits.

All JSON paise fields are canonical base-10 **integer strings**. Use `"4175"` for ₹41.75, `"0"` for known zero, `"-400"` for a ₹4 credit and JSON `null` for unknown. Numeric JSON amounts, fractional strings, leading zeroes and exponents are invalid. Zod parses strings to bigint. Express uses `stringifyIntegers` as its JSON replacer. The same function works with JSON.stringify elsewhere.

## What each value means

| Value                            | Calculation or evidence                                                                                                                                                 |
| -------------------------------- | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Original listed value            | Preserve the merchant's original displayed amount even after cancellation or partial delivery.                                                                          |
| Merchandise subtotal             | Prefer the explicit source subtotal. Otherwise sum purchase line totals for a complete set of lines.                                                                    |
| Delivered merchandise            | Sum eligible delivered line values for a complete set. Fall back to the source delivered subtotal when line evidence is incomplete. A cancelled order contributes zero. |
| Discounts and additional charges | Store positive summary magnitudes. Prefer explicit source summaries and compare them with the breakdown. Exclude reward redemptions from ordinary savings.              |
| Potential payment                | Start from the listed amount, or the merchandise subtotal where available, and add only signed adjustments explicitly excluded from that basis.                         |
| Confirmed paid                   | Sum confirmed payments backed by merchant receipts, a payment provider or a bank statement. Without any confirmation the amount stays unknown.                          |
| Expected refund                  | Sum expected values of outstanding refund records. Completed and failed entries leave the outstanding balance. Keep original expectations on each refund.               |
| Confirmed refunded               | Sum explicitly confirmed amounts on completed refunds. An initiated refund alone leaves the amount unknown.                                                             |
| Net confirmed cash outflow       | Confirmed paid minus confirmed refunded. Unknown inputs give an unknown result. Expected amounts never enter this subtraction.                                          |

For an eligible itemised invoice with full delivery confirmed, use its printed invoice value as one merchant receipt payment and its merchandise subtotal as delivered spending. Separate confirmed payments supersede this fallback. Keep printed line amounts for product and category breakdowns and flag any rounding difference. Missing refund information can still leave net cash unknown. Dashboard and report totals sum known amounts only.

An explicitly complete, empty ledger can establish zero adjustments or refunds. A missing collection in a fragment cannot establish zero. A complete empty payment list still provides no proof of payment. Summary fields and per-line amounts are different views of the same spending. Do not add them together.

## Quantities and line prices

A line total already covers all purchased packs. Only multiply a unit price when the source explicitly provides a unit price and the correct quantity basis. The calculation service uses line totals directly. For a fully delivered line it can use the original line amount. A partly delivered line needs explicit delivered value or a reported order-level delivered subtotal.

Cancelled orders, cancelled shipments, cancelled lines, out-of-stock products and zero delivered packs contribute no delivered spend or quantities. Mark flyers explicitly with `isFlyer`. Genuine free merchandise retains delivered quantity at zero cost. The promotional flag alone does not identify a flyer. A refunded quantity is financial evidence and does not reduce physical quantities by itself.

## Adjustments and loyalty

Fees, taxes and surcharges are positive. MRP discounts, coupons, waivers and reward redemptions are negative. Other adjustments may have either sign. Keep each distinct adjustment once. A line's explicit discount is explanatory when the adjustment breakdown already covers it.

Each adjustment carries separate `includedInMerchandise` and `includedInOrderTotal` flags. True means the basis already reflects it. False means add the signed amount once. Null means the basis cannot safely be adjusted. Never subtract a discount from a price already reduced by that discount.

Rewards have a direction and an exact quantity in millionths of a reward unit. Monetary equivalents must be explicit. A point has no assumed conversion rate. Record the monetary effect through a reward adjustment with its inclusion flags. The matching reward transaction is supporting evidence only. With a redemption but no corresponding pricing evidence, the potential payment stays unknown.

## Refund lifecycle and reconciliation

Refunds can be UNKNOWN, EXPECTED, INITIATED, PROCESSING, COMPLETED or FAILED. A later observation can skip intermediate stages. Completion needs explicit source evidence. Neither elapsed time nor the expected value supplies that evidence. A completed refund with unknown amount stays unquantified. A new attempt with a distinct identity is a separate record.

Compare source and calculated subtotals, adjusted listed and merchandise amounts, payment evidence, reward equivalents and completed versus expected refund amounts. Check delivery differences against refund evidence and flag excess refunds. The service returns reason codes and stores REVIEW for discrepancies. MATCHED requires a complete snapshot, known comparable amounts and no pending payments or outstanding refunds. Otherwise use UNKNOWN. Reconciliation never fabricates a payment or credit to balance an order.

## Dashboard and reports

A reporting range includes both calendar dates in Asia/Kolkata. The order placement instant selects the period. Weekly buckets start on Monday. Total spent uses the delivered merchandise value, while recent order cards show listed amounts. The average includes deliveries with a known merchandise amount, including priced partial deliveries, and rounds to the nearest paise. Category and product sections use eligible delivered lines. They cannot allocate an unexplained order-level amount.

When the stored delivered subtotal is absent, `reportingAmounts` can sum recorded item prices for a fully delivered order. Every saved shipment and merchandise line must show delivery, known quantities must agree and each line needs a known value. Free items contribute zero and flyers are excluded. The same rule applies to existing imports on read. It leaves the stored snapshot, payment and refund evidence unchanged. Missing delivery evidence, missing delivered amounts and reconciliation issues have separate review messages. “None recorded” in pending refunds means no pending refund is on file.

The previous-month comparison uses the calendar month immediately preceding the first selected month. Financial aggregation happens on the backend. Charts convert values to plotting coordinates only after aggregation. Category filters apply to delivered lines. The spending overview uses whole matching orders for payments, cash outflow and pending refunds.

## Business examples

- ₹495 listed with a ₹60 out-of-stock item yields ₹435 delivered merchandise. The ₹60 initiated refund is expected. Its completion and confirmed amount remain unknown.
- ₹1,292.25 with ₹4 in redemption savings excluded from the displayed total gives a potential ₹1,288.25 payment. Only reliable payment evidence can confirm it.
- Two units sold together for ₹88 contribute ₹88 once.

These are calculation examples only. The seed contains no orders.
