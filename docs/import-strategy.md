# Import strategy

## Zepto access

[Zepto’s Terms of Use, section 10.4](https://www.zepto.com/s/terms-of-service) restrict automated collection. No approved purchase-history feed or personal-project exemption was verified. Use the companion only with permission. The file formats below describe the local importer, with no assumption that Zepto offers a particular export.

## Selenium sync

**Sync Zepto** starts a single visible ChromeDriver session. Use only with permission. Selenium Manager resolves the matching driver with statistics disabled. Chrome runs in a temporary private window. Enter your phone number and OTP on Zepto. The app never reads the values or imports cookies. Complete sign-in within five minutes.

The reader scrolls the rendered Orders panel until the configured cutoff, the end of the list or a discovery limit of 90 seconds or 300 orders. It searches each card for an order link before considering a click on a uniquely matched placement label. Multiple visible links to the same order path count once. It opens one detail at a time, scrolls to the lower bill panel when needed and waits for the fields to settle.

The reader can use a placement time, listed total and explicit delivery or cancellation status from the matched history card when the detail page omits them. Conflicting placement times block the record. The time distinguishes same-price cards placed a minute apart. The detail page supplies the permanent order identity. A listed total never confirms payment.

The reader checks the delivered item count against product rows, counting a multi-pack purchase as one row. When the count matches and each missing row says **Out of Stock**, the preview shows a partial delivery. Only delivered lines contribute to merchandise spending. A **Refund completed** badge records the refund status. The credited amount stays unknown without an explicit refund amount. The app never deducts the refund a second time from delivered merchandise.

If the reader cannot verify the item list, it can offer a summary for review when the order number, placement date, total and delivery or cancellation status are clear. This saves no product rows. A later scan can add the complete list to that order. Conflicting evidence stays unverified or is skipped.

Selenium looks for **Load More** below the last order card, scrolls it into view and clicks it automatically. It waits for new order links or unique placement and amount pairs before moving on to the next batch. If no new entries appear for eight seconds, it can retry the same batch once when the button is available. It repeats these steps if returning from an order resets the panel. It skips controls inside individual cards and stops clicking if the control is ambiguous, covered or disabled. The preview explains when the scan cannot verify coverage back to the cutoff.

A sign-in interruption, access challenge or rate limit stops navigation. Closing the dialog cancels the session. The preview counts discovered entries, records available for review, duplicates, skips and recognised deliveries. Check skipped entries and review the products before selecting orders and choosing **Confirm import**. For confirmed Selenium batches, Sync history retains the count discovered before review. Older records have only the submitted count.

## Optional Chrome companion

**Scan this window with the companion** in a [paired tab](extension-setup.md) reads open order details and loaded cards from `/account/orders` in that window. The companion follows matching `/order/` links. For an unlinked card with a unique timestamp and amount, it may open a temporary copy of Orders and activate the visible placement label. It skips ambiguous cards and checks the resulting order path. It opens one detail at a time, up to 30 entries per scan, without scrolling or paginating. Login, access challenges and rate-limit messages stop the scan. Closing the dialog during collection cancels it. There is no periodic job.

The reader recognises **Order Placed at** on a detail page and **Placed at** on its history card. It requires a year and rejects conflicting timestamps. It ignores **Order Arrived at** when choosing the purchase date. In the item list it separates pack descriptions from purchased units, keeps zero prices and reads the current line amount once. Crossed-out prices are excluded. **Item Total**, **Total Bill**, explicit Z-Coins deductions and the delivery charge are recorded separately. A free delivery fee is zero. A missing fee stays unknown.

A stable path identifier supplies the order key if the printed number is unavailable. Query strings are excluded from stored links. Both readers send structured fields only to the local preview as `zepto-view`. The adapter validates each record, parses integer paise and applies the same cutoff and duplicate checks as for files. Every page is a partial snapshot and requires explicit selection. No payment, shipment or refund is inferred. The displayed formats were checked against supplied screenshots and local samples. Live Zepto markup remains unverified.

## Supported files

Use **Import documents**. Select or drop up to 30 files, at most 10 MB each, 20 MB total. Preview supports 300 orders per batch and 500 lines per order. Files are processed on this Mac. The preview retains parsed records in memory for up to 15 minutes, with at most four batches. Select only reviewed records and confirm. No file path, image or full document is stored in the ledger.

### Structured JSON

Provide UTF-8 JSON as one order, an array, or a wrapper containing an `orders` array. The exact schema lives in [shared/src/imports.ts](../shared/src/imports.ts). Supply `merchantCode` set to `zepto`, `externalOrderId`, an offset-bearing ISO `placedAt` timestamp, `sourceTimezone` such as `Asia/Kolkata`, and a nonempty `items` list. Each line needs a stable `sourceKey` and a `product` with `originalName` plus `packText`, `externalProductId` or `identityHint`. Prefer explicit merchant IDs. Use `packsOrdered`, `packsDelivered`, `fulfilmentStatus`, `linePurchasePaise` and `deliveredLinePaise` when available. Monetary fields are integer paise encoded as strings. Counts are JSON integers. Use the full contract for shipment, adjustment, payment, refund and reward evidence. Unknown properties inside an order are rejected.

### CSV

Use UTF-8, comma separation and the exact case-sensitive required headers below. Use one row per order line. Prices here are decimal **rupees**. Retain stable keys across exports.

```csv
orderId,placedAt,product,lineTotal,lineKey,quantity,status
```

- `placedAt` must be an ISO date and time with a UTC offset. `quantity` counts packs. `lineTotal` already covers those packs. `status` is one of `DELIVERED`, `PARTIAL`, `PENDING`, `CANCELLED`, `OUT_OF_STOCK` or `UNKNOWN`.
- Optional columns are `productId`, `pack`, `brand`, `variant`, `shipment` (positive sequence), `delivered` (packs), `deliveryTotal` (delivered line rupees), `discount` (line rupees), `orderTotal` (listed rupees) and `orderStatus` (COMPLETED, CANCELLED, IN_PROGRESS or UNKNOWN).
- Supply one consistent date, order status and total for each order. Include all lines of each represented order in the same file. CSV has no payment confirmation and is treated as a partial record. Include a product ID or pack to allow matching across orders. Otherwise a line-specific fallback keeps unidentified items separate.

### PDF, saved documents and screenshots

For a copyable Zepto **Tax Invoice / Bill of Supply**, the reader uses the printed column positions across pages to separate wrapped names and packs, quantity, unit MRP and final line amounts. It preserves the printed **Item Total** and **Invoice Value**. Preview flags differences between the item total and the sum of the lines. A difference greater than one paise per row in aggregate, a missing row or an ambiguous column stops this import.

The reader uses the printed invoice date at midnight in India. Verify it against the order date. An invoice alone leaves delivery and payment unknown. The importer records the invoice value as pending evidence. Confirm full delivery during preview or later in Orders to count the invoice as paid. A subsequent matching import showing full delivery of every item can also confirm a saved invoice with pending evidence. Partial deliveries, cancellations, refunds and separate payment records block this shortcut. Credit notes are unsupported. Choose one source per purchase because the invoice and website can use different order references. The app does not automatically download documents or combine different references.

The generic reader recognises one itemised order per document. It looks for a labelled order ID and date, then a three-column product, quantity and line amount table. An explicit status establishes delivery. Clear totals and discounts may also be recognised. It does not infer payment, fulfilment or a missing quantity. Date-only labels use midnight in India.

- Saved TXT and HTML use visible text and table separators. No scripts or linked resources run.
- macOS PDFKit reads text from unlocked, copyable PDFs of up to 30 pages. The reader can retry with macOS Vision for scans. Vision reads PNG and JPEG screenshots locally.
- The table reader was checked against one Zepto tax invoice layout. The generic reader handled a labelled document and a clear, high-contrast screenshot. A low-contrast image lost a quantity and was rejected. Different columns, split orders and unfamiliar dates may be rejected or read incorrectly. Check the preview line by line. Never confirm an ambiguous result.

## Local API

`POST /api/imports/zepto/scan` accepts an empty JSON object and streams newline-delimited progress messages followed by a preview or a sanitised error. Aborting the response cancels the scan. The caller cannot choose a URL, browser profile or script. The same preview, duplicate checks and confirmation apply to both scanners.

Send the selected merchant and base64 file contents with their file extensions to `POST /api/imports/preview`. Discard via `DELETE /api/imports/:id`. Confirm selected indices at `POST /api/sync/start`. Read progress from `GET /api/sync` and cancel via `POST /api/sync/cancel`. Cancellation applies between transactions. `GET /api/sync/history` exposes run summaries and fixed-vocabulary issues. Preview errors are shown before any run starts. Writes require a configured local frontend Origin, JSON and `X-TrackMyExpense: 1`. Keep the browser and API on loopback.

Each processed version has an import receipt. Already imported or repeated versions are marked duplicate in preview. Identity checks still apply to changed versions, including overlapping order snapshots. Avoid mixing unrelated key schemes for the same order. The app will not treat a duplicate-only batch as a successful sync.

## Entry points

- `shared/src/imports.ts` exports the wire type `OrderImport`, strict Zod schemas for the order and its parts, parsed types and `ImportResult`. Use `orderImportSchema.parse` at a boundary. The backend accepts the original wire payload and validates it before opening a transaction.
- `backend/src/persistence/orders.ts` provides `importOrder(payload)` and `readOrder(merchantCode, externalOrderId)`. A successful import returns the internal ID, whether the order was created, the reconciliation status and difference codes.
- `catalogue.ts` handles product identity, brands and classification history. `ledger.ts` handles adjustments, payments, refunds and rewards. `sync.ts` starts and finishes sync runs and records and resolves sanitised issues. The API in `backend/src/api/imports.ts` orchestrates previews, explicit confirmation and cancellation.

## Write contract

Provide a registered enabled merchant code, external order ID, ISO 8601 placement instant with offset and an original time zone accepted by Intl. Use INR and decimal integer strings for [monetary values](expense-accounting.md). Separate the listed amount and optional source subtotals from evidence of payment.

A fragment may omit unavailable collections or nullable values. Set `snapshotComplete` to true only after verifying all pages and all six collections. A complete payload supplies shipments, items, adjustments, payments, refunds and rewards, including empty arrays where absence is known. All referenced shipment sequences and item keys must resolve. Duplicate identifiers within a collection fail validation.

## Identity and replay

| Record                | Stable match within its scope                                                                                                                                  |
| --------------------- | -------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Order                 | Merchant and external order ID. An optional additional reference may arrive later.                                                                             |
| Shipment              | Order and external shipment ID, with stable positive shipment sequence as fallback.                                                                            |
| Product               | Merchant and external product ID, with a structured fallback built from normalised name, brand, variant, original pack text and optional stable discriminator. |
| Order item            | Order and external line ID where available, plus a stable order-wide `sourceKey` for each occurrence.                                                          |
| Adjustment and reward | Order and stable `sourceKey` within each collection.                                                                                                           |
| Payment and refund    | Order and external reference where available, plus a persistent fallback `sourceKey`.                                                                          |

Keep source keys stable even after obtaining an external ID. Use a source-provided immutable key or generate one with `occurrenceKey(scope, occurrence)` from a stable non-sensitive scope and positive occurrence number. If the merchant repeats a line ID per shipment, qualify it with the stable shipment identity. Separate repeats of the same product require different occurrence keys. Avoid mutable prices, statuses, timestamps of retrieval and positions on a partial page. When the source cannot distinguish occurrences reliably, defer the ambiguous record for review.

Product identity uses exact Unicode-normalised, lower-case text with consistent whitespace. Pack sizes and variants remain distinct. An optional `identityHint` can distinguish otherwise identical listings. Keep it stable. There is no fuzzy name match. Ambiguous IDs, conflicting pack or variant evidence, or conflicting confirmed financial amounts abort the transaction. New IDs attach to an existing fallback match without changing historical references.

## Transaction and preservation rules

1. Validate the payload and find the merchant. Read the existing order with its children in one Prisma transaction.
2. Resolve the order and shipments. Resolve each product, then create or enrich its individual line. Preserve the original name, pack label, prices and quantity text. An import cannot replace a classification.
3. Resolve optional line references and merge adjustments, payments, refunds and reward records. Keep confirmed evidence through later incomplete or lower-status observations.
4. Read the combined stored records again. Recompute accounting once from that union. Check the storage range and write the summary before commit. A failure rolls back every write for that order.
5. A fragment never deletes omitted rows. Growing an incomplete snapshot prevents treating its totals as exhaustive. If a claimed complete snapshot omits a prior record, preserve it and flag `MISSING_PREVIOUS_RECORDS` for review. No import performs automatic deletion.

An absent, null or UNKNOWN observation cannot erase a known fact. A zero amount remains meaningful. Replaying a payload can refresh synchronisation timestamps, while the identities and number of financial rows remain stable. Late evidence can advance payment and refund status. A manual classification always wins over AI. See [database design](database-design.md).

## Privacy and run history

Extract only public catalogue attributes and permitted financial metadata. Never supply passwords, OTPs, cookies, tokens, card or bank details, contact information or raw merchant payloads. Use opaque non-account payment and refund references. Strict schemas reject additional fields and disallow account-like numeric payment references. Text validation is a safeguard. The merchant adapter must still select safe source fields.

The repository retains only HTTPS URLs on the registered merchant origin with recognised public path segments or known identifiers. It removes query strings and fragments and drops links with credentials or unrecognised paths, including untrusted image hosts. No URL is fetched.

Record sync issues with enumerated codes. Descriptions and run summaries come from a local fixed vocabulary. Keep exception messages, URLs and validation payloads out of logs. Sync issue and order foreign keys enforce merchant consistency. A failing order can be recorded as an issue outside its rolled-back transaction without undoing other orders.
