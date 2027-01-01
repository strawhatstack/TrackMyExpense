# TrackMyExpense implementation progress

- [x] Review the existing code, six mockups and Phase 2 schema. Both original migrations are applied.
- [x] Document the section 10.4 restriction on automated collection and add an on-demand Chrome reader with local preview.
- [x] Add storage for preferences, classification jobs and replay detection without resetting SQLite.
- [x] Build paginated queries, financial analytics and catalogue editing.
- [x] Implement preview, local document readers, transactional sync, cancellation and history.
- [x] Implement local-only classification, persistent retries and manual precedence.
- [x] Add consistent backups, guarded restore and local PDF reports.
- [x] Build the Chrome companion and macOS launchers.
- [x] Implement the six responsive screens and detail routes from the references.
- [x] Verify with a clean build, local runtime checks and isolated disposable data only.
- [x] Update operating documentation and record limitations.

Review each invoice and OCR result before saving. Keep the production database free of demonstration purchases.

## Manual verification on 29 December 2026

- A clean npm install, dependency tree, audit, Prisma generation, validation, migration deployment, reference seed, schema comparison, formatting, lint, type checking and production builds passed. SQLite integrity and foreign keys were clean. The default workspace contained one merchant, 18 categories, zero orders and zero products.
- Checked Vite and the built server on loopback. Repeated launcher startup reused the same process. The stop command left Ollama running. Startup verification suppressed opening a personal Chrome window.
- Reviewed all six pages in a temporary Chrome profile across 1280 × 800, 1440 × 900 and 1470 × 956, plus a narrow dashboard. Reviewed local PDF output with rupees, page counts and timestamps.
- Used a disposable database for structured imports, replay detection, a changed order, cancellation of a shipment, pending refund treatment, weighted unit prices, Ollama inference and retry, manual precedence, archive protection, merging categories, snapshot creation, restore and recovery from the safety copy. Removed the disposable database and its backups from the workspace. A cross-origin write was rejected.
- Generic HTML, TXT, PDF and a high-contrast screenshot parsed in preview. A low-contrast screenshot missing a recognised quantity was rejected. No actual Zepto document or logged-in session was used.

## Chrome companion 1.1.0

In a temporary Chrome profile with external DNS disabled, the updated workspace paired and previewed locally supplied HTML. Two links to one order produced one temporary tab and one preview row. The reader closed the temporary tab and kept the history page open. Confirmation stayed disabled until selection. The preview was discarded without saving orders. Other checks covered product cards, tables, split quantity and currency labels, popup cancellation, absent tabs and a simulated rate-limit message.

## Chrome companion 1.1.1

A temporary profile with external DNS disabled previewed a locally supplied page with a stalled image, a zero-size frame and a standalone login link. Separate sign-in, visible verification, rate-limit and access-denied samples stopped the scan with distinct messages. The workspace offered to open Orders only when the relevant tabs were absent. The sample preview was discarded.

## Chrome companion 1.1.2

Using the supplied screens as layout references, a temporary offline Chrome profile previewed a standalone order, a linked card and a card with a clickable placement label. Two sample orders on the same day kept their separate times. The preview used the placement time, preserved multiple units and zero prices, ignored crossed-out amounts and showed the merchandise subtotal, delivery fee, reward deduction and listed bill separately. Previews were discarded.

## Zepto invoice reader

Checked local PDFKit extraction and validation in memory against a supplied multi-page Tax Invoice / Bill of Supply. The reader separated wrapped descriptions, pack labels, purchased quantities, unit MRP and final amounts. The printed subtotal and line sum were preserved independently. Delivery and payment stayed unconfirmed. No purchase was saved.

## Zepto scan and Chrome companion 1.1.4

In a blank Chrome window, eight isolated history card layouts with sibling links and split day suffixes yielded eight dated entries. Checked the native placement label click, independent scroll panel, repeated paths, ambiguous cards, conflicting dates, arrival-only fields, explicit card status, partial delivery, crossed-out prices and rate-limit detection. No live account or purchase was used for this check.

## Selenium pagination

On a blank Chrome page, Selenium followed a split **Load More** label in a nested footer and a delayed button with a down arrow. Two clicks expanded 8 layout links to 16 and then 18. It ignored rating, reorder, sidebar and in-card controls. A separate check used an unresponsive first click and a new wrapper around each batch. Selenium retried once and stopped after the list crossed the configured date. Isolated item labels covered split decimal prices, quantities, explicit free items, crossed-out amounts and missing rows.

## Zepto scan and Chrome companion 1.1.7

Checked the shared reader in a blank Chrome tab with isolated layout labels. Same-price cards a minute apart retained their distinct times and statuses. The reader distinguished multi-unit lines from item counts, read an out-of-stock row without a quantity, preserved alternative pack sizes and rejected a conflicting placement time. A completion badge alone left the refund amount unknown. A separate refund amount label supplied the credit. An incomplete list with a clear order identity and bill produced a summary without any product rows.

## Remaining validation

The optional companion requires a Chrome extension reload and fresh pairing. Selenium works independently. The updated reader still needs verification against signed-in history. Long-running file cancellation remains unverified.
