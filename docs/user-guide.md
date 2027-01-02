# Using TrackMyExpense

## First run

1. Open `TrackMyExpense.command` in Finder. It starts the built application and opens Chrome at [localhost:3000](http://localhost:3000). Keep the project folder together. You can close the Terminal window after startup.
2. In **Settings**, check your name, default period, thumbnail choice, import cutoff and [local AI settings](ai-classification.md). The default cutoff is 1 July 2026 in India. Changing it governs future imports and leaves saved history intact.
3. With permission for automated access, click **Sync Zepto**. Sign in directly in the temporary Chrome window, complete any OTP and location prompts and leave it open. Selenium opens Orders and visits each detail page. If Zepto leaves you on its home screen, open **Profile → Orders** in that window. The window closes when the scan ends. Return to TrackMyExpense to review the results. The [Chrome companion](extension-setup.md) is optional. To use [saved documents](import-strategy.md), choose **Import documents** and drop or select files. File imports work without the companion.
4. Check every detected order, date, price, discount, delivery status and discrepancy against the source. Warnings require selection before import. Leave a record unchecked if the reader missed a line or misread a number. **Confirm import** writes the selected orders. Closing the progress window leaves the batch running. **Cancel import** stops between orders, preserving committed records. Check **Settings → Sync history** for counts and sanitised issues.
5. Use **StopTrackMyExpense.command** when finished. Avoid quitting during an import, report export or restore. Stop a development server with Control-C.

## Short local address

Double-click `TrackMyExpense.localhost.command` in Finder to open `http://trackmyexpense.localhost`. Use this shortcut each time. The address works in its own Chrome window, which shares the same expense database with the regular launcher. Use **Sync Zepto** or **Import documents** there. For the optional paired Chrome companion, keep using `TrackMyExpense.command` in your usual profile. **StopTrackMyExpense.command** stops the app for both windows.

## Review a Zepto scan

Compare same-price orders by placement time and order number. A cancelled order contributes zero to spending. For a partial delivery, check the delivered count and the out-of-stock products. The order list shows the original listed total. Open the order to see the delivered value and any confirmed refund. The dashboard counts only delivered goods.

**Summary only** means the reader could verify the order but could not read the entire item list. Review the date, status and bill before selecting it. You can sync again to add the items. A missing credit amount stays unknown even when Zepto shows a completed refund.

## Import a downloaded Zepto invoice

On the order page, choose **Download Invoice / Credit Note** and save the tax invoice PDF. In TrackMyExpense, open **Settings → Import documents** and select it. Check the date, quantities, line prices and printed total before selecting the order and choosing **Confirm import**. A credit note cannot establish a purchase.

Use one source per purchase. The PDF and the website can show different order numbers. For an existing unverified invoice, open **Orders**, switch **Known status** to **Unverified** and select the invoice. Choose **Confirm delivery**, check the printed amount and choose **Mark delivered and paid** if everything arrived. No re-import is needed. For a new invoice, select it in preview and tick **I received all items** before saving. Leave this unchecked for partial deliveries or disputed amounts. The Dashboard and Reports include delivered purchases and show recorded payments separately.

## Exploring your records

Choose **Last 6 full months** or **Last 3 full months** in the date picker to see completed calendar months. In January 2027 these ranges cover July through December 2026 and October through December 2026, respectively. **Last 90 days** includes today and the preceding 89 days. Dates use Indian time and include both endpoints. To view a fixed period, choose its exact start and end dates. Use **Settings → Default period** to choose a preset for startup.

Longer ranges open with monthly spending on the Dashboard. Switch the chart to daily or weekly for more detail. The date range also applies to Orders, Products, Categories and Reports. If older months are missing, set **Settings → Import from** to 1 July 2026 and run **Sync Zepto**. Review and confirm new orders to add them to your saved history.

Orders with both order and delivery status unknown are hidden from the default order list, recent orders and report rows. Choose **Unverified** in the Orders status filter to review them. This display filter preserves saved records and financial totals.

The **Delivered orders** count reflects saved deliveries in the selected period. Compare it with the browser preview, which also includes duplicates and may include cancelled or unverified orders. When a delivered order has no stored subtotal, Dashboard, Orders and Reports use its recorded item prices if every merchandise line is delivered and priced. This also works for previous imports. Payment confirmation stays separate.

- **Dashboard** shows delivered merchandise and known pending refunds. Use the calendar to change the inclusive India date range. Compare daily, weekly or monthly figures. Hover over charts for values and follow category or order links for details. Scroll to see cash, charges, discounts, rewards and the previous month's merchandise spend. A dash means a figure is unavailable. No recorded orders in a period does not establish that no real purchases took place.
- **Orders** searches item names and merchant order IDs. **More filters** includes merchant, refund state and rupee limits on the listed amount. Read the delivery status of each shipment and item before comparing the listed and delivered amounts. Confirmed payments and completed refunds determine cash outflow. See [accounting](expense-accounting.md).
- **Products** switches between families and individual items. Choose the measurement and chart to compare weighted unit prices, quantities and monthly spending. Open a purchase date for the order. An external link appears only for a recognised public merchant path. Thumbnails use local product symbols.
- In **Products → Families**, select a family and click **Edit family icon**. Leave **Apply to** set to the family to give it an image or emoji. This changes the family in Products and the category breakdown. Individual products keep their own icons. To change one, select it under **Apply to** or use **Individual → Edit icon**.
- Choose **Upload image** or enter one emoji, check the preview and click **Save icon**. To reset it, select **Use automatic icon** and save. When a family shows only one product, its automatic icon uses that product’s custom icon if available. Turn on **Product thumbnails** in Settings to show family and product icons.
- **Categories** starts with 18 categories. Choose **New category**, enter a name, choose an icon and colour, then click **Save category**. You can also choose **+ New category…** in the **Category** dropdown under **Review classification** in Products or Categories. This selects the new category for the product. Click **Save classification** to apply it. New categories are available to local AI for future classifications. Existing assignments stay in place until you change them or reclassify eligible products.
- In **New category** or **Edit category**, select **Upload image** to use a picture in the category list and header. Select **Replace image** to change it or **Use built-in icon** to return to the icon picker. Click **Save category** to apply the change. You can also change the name or colour without replacing the image.
- Product, family and category images can be PNG, JPEG or WebP files up to 5 MB. The app saves only a 128 × 128 PNG thumbnail in your local database. Backups include these icons.
- Merge compatible categories to move current products while preserving history. Archive only unused categories. Back up before a merge.
- **Reports** includes **Spending overview**, **Category breakdown**, **Top products** and **Purchase quantities** by default. Uncheck any section to omit it from both the preview and the PDF. Filter by date, merchant or category. An empty category selection includes every category. Order-level figures in the overview include the entire matching order. **Export PDF** opens a temporary local headless Chrome instance, closes it and downloads an A4 PDF to the browser's chosen destination. Choose a private local folder.

## Backups and restore

1. In **Settings → Local storage**, click **Back up database**. The folder button opens the database-specific backup directory in Finder. The default is `backend/backups/trackmyexpense/`. Files include all stored orders, history, settings and classification records. They are private SQLite files without separate application encryption.
2. Finish ongoing operations and close extra tabs. Click **Restore backup**, choose the dated file and type `RESTORE`. Confirm only if you want to replace the current workspace.
3. The app checks SQLite integrity, foreign keys, schema and migration history. It creates and verifies a safety snapshot first. The SQLite backup API restores into the database transactionally. The app checks the restored database and reloads. The snapshot named `safety-…` can undo an unwanted restore.
4. Use the same database name and migration version for recovery. Keep backup filenames intact. Never replace an open database file in Finder. Raw source files and downloaded reports are separate from database backups.
