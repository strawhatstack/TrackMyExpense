<img src="frontend/public/logo.svg" alt="" width="80" align="right" />

# TrackMyExpense

A private expense tracker for macOS. Import Zepto orders, see how much you spent on the items that arrived, and compare prices across brands and pack sizes. Your purchase history lives in SQLite on your Mac. You can use the app without an AI model or a Chrome extension.

[Mac setup](#mac-setup) · [Developer setup](#developer-setup) · [First import](#first-import) · [Features](#explore-your-spending) · [Local AI](#local-ai) · [Backups](#backups-and-restore) · [Troubleshooting](#troubleshooting) · [Project structure](#project-structure)

## Mac setup

**Already set up?** Double-click [TrackMyExpense.command](TrackMyExpense.command) in Finder. Chrome opens [the dashboard](http://localhost:3000/dashboard). When you finish, double-click [StopTrackMyExpense.command](StopTrackMyExpense.command).

### What you need

| Requirement                               | How to check                                | Used for                                         |
| ----------------------------------------- | ------------------------------------------- | ------------------------------------------------ |
| Node.js 24.11 or later in the 24.x series | `node -v`                                   | Launcher, API and builds                         |
| npm 11                                    | `npm -v`                                    | Installing all four workspaces from one lockfile |
| Apple Command Line Tools or Xcode         | `xcode-select -p` and `swiftc --version`    | Building the local PDF and image reader          |
| SQLite command-line tools                 | `sqlite3 --version`                         | Database backup and restore                      |
| Google Chrome                             | Check for `/Applications/Google Chrome.app` | Opening the app, Zepto scans and PDF exports     |

If the Apple tools are missing, run `xcode-select --install` and finish the installer. If you use Homebrew on Apple silicon and need Node 24, run the following in Terminal. The launcher already checks Homebrew’s Node 24 directory.

```sh
brew install node@24
export PATH="$(brew --prefix node@24)/bin:$PATH"
node -v
npm -v
```

The first install needs internet access to download dependencies. Keep the project together in a private, writable folder outside cloud sync. The database and its backups live inside that folder.

### Start with Finder

1. Open the project folder containing [package.json](package.json) and double-click **TrackMyExpense.command**.
2. Leave Terminal open during setup. The launcher installs missing dependencies, prepares SQLite, applies pending migrations, seeds Zepto and 18 starter categories, and builds the app when needed. Seeding preserves your edits.
3. When Chrome opens [localhost:3000](http://localhost:3000), visit [System status](http://localhost:3000/status). **Backend API** and **SQLite database** should both say **Connected**. You can now close the launcher’s Terminal window.
4. Open [Settings](http://localhost:3000/settings) to choose your default period and import start date. A new database has no purchases until you [confirm an import](#first-import).

Closing Chrome leaves the service running. Wait for imports and exports to finish, then use **StopTrackMyExpense.command**. It stops only the launcher-managed app. Ollama and development servers run independently.

<details>
<summary>Optional shortcut for a shorter local address</summary>

Open [TrackMyExpense.localhost.command](TrackMyExpense.localhost.command) to use `http://trackmyexpense.localhost` in a separate Chrome profile. The shortcut points to the same local app and database. Use the regular launcher at `http://localhost:3000` for the paired Chrome companion. See the [shortcut guide](docs/user-guide.md#short-local-address).

</details>

## Developer setup

Use this path for live code changes. Stop the Finder-launched app first because both modes use the same ports and database by default.

Open Terminal in the folder containing `package-lock.json`. For example, run `cd ~/Documents/TrackMyExpense` if the project is in Documents. For a fresh checkout, run these commands in order.

```sh
npm ci
npm run db:generate
npm run db:migrate
npm run db:seed
npm run build
npm run dev
```

The database steps generate the Prisma client, create or migrate the local database, and insert missing reference data. The full build compiles the Swift receipt reader as well as the four TypeScript workspaces. **No `.env` file is required** for the defaults.

Open [localhost:3000](http://localhost:3000) and keep the terminal running. Check [System status](http://localhost:3000/status) for the API and database connections. Press **Control-C** to stop.

On subsequent runs, use `npm run dev`. It builds the extension once and watches the shared package, API and frontend. After a dependency or schema update, [back up your database](#backups-and-restore), stop the app and repeat the setup commands.

## First import

In [Settings → Zepto sync](http://localhost:3000/settings), check **Import from**. New workspaces start at **1 July 2026**, the earliest supported date. A later cutoff limits future imports and leaves saved orders intact. The dashboard date picker controls which saved orders you see.

### From a saved invoice or export

1. Choose **Import documents** on the Dashboard or in Settings. For a Zepto PDF, use the tax invoice from **Download Invoice / Credit Note**. A credit note alone cannot establish a purchase.
2. Select or drop the files. Supported formats include PDF, PNG, JPEG, HTML, TXT and [structured CSV or JSON](docs/import-strategy.md#supported-files). Each batch allows up to 30 files, 10 MB per file and 20 MB total.
3. Compare the preview with the source. Check the order number, date, quantities, prices and delivery status. For an eligible invoice, tick **I received all items** only if the entire order arrived and the printed payment amount is correct.
4. Select the reviewed orders and choose **Confirm import**. Check **Settings → Sync history** for saved and skipped counts. Previews expire after 15 minutes.

Use one source per purchase. The same purchase can have different order numbers on a PDF and the website. Check both the amount and the items before saving a possible duplicate. TrackMyExpense has no manual expense entry.

### From Zepto in Chrome

> [Zepto’s Terms of Use, section 10.4](https://www.zepto.com/s/terms-of-service) restrict automated collection. Use browser scans only with permission. Both options below run on request and require review before saving.

| Option                                  | When to use it                                                               | How it reads orders                                                                                                                                       |
| --------------------------------------- | ---------------------------------------------------------------------------- | --------------------------------------------------------------------------------------------------------------------------------------------------------- |
| **Sync Zepto**                          | You want the app to open a fresh Chrome window. No pairing is needed.        | Selenium clicks **Load More** and visits order details one at a time. List discovery stops at the cutoff, the end of the list, 300 entries or 90 seconds. |
| **Scan this window with the companion** | You already have Zepto open in the same Chrome window as the paired app tab. | The extension reads up to 30 loaded entries, prioritising open order details. Load older entries yourself before scanning.                                |

For **Sync Zepto**, sign in and enter any OTP directly on Zepto. If the window stays on the home page, open **Profile → Orders**. Leave the window open until the scan finishes. Selenium Manager may download a matching ChromeDriver on first use or after a Chrome update.

Review the oldest date found and any skipped entries. Site layout changes can leave a scan incomplete. Select only the orders you checked, then choose **Confirm import**. Follow any sign-in, verification or rate-limit prompts on Zepto.

<details>
<summary>Install and pair the optional Chrome companion</summary>

1. Start the app at [localhost:3000](http://localhost:3000). If needed, run `npm run build:extension` from the project root.
2. Open `chrome://extensions`, turn on **Developer mode**, choose **Load unpacked** and select the `extension/dist/` folder.
3. Refresh [Settings](http://localhost:3000/settings). With that tab active, click the TrackMyExpense extension icon. Enter its six-digit code under **Zepto sync** and click **Pair** within two minutes.
4. Open Zepto Orders in the same Chrome window. Return to the paired tab and select **Scan this window with the companion**.

Reloading the app tab clears pairing. After an extension update, reload it in `chrome://extensions`, refresh Settings and pair again. See the [Chrome companion guide](docs/extension-setup.md) for permissions and troubleshooting.

</details>

## Explore your spending

The date picker applies across the app. **Last 6 full months** and **Last 3 full months** cover completed calendar months. **Last 90 days** includes today. Dates use India time (`Asia/Kolkata`) and include both endpoints. See the [user guide](docs/user-guide.md) for a walkthrough.

| Page                                           | What you can do                                                                                                                                   |
| ---------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------- |
| [Dashboard](http://localhost:3000/dashboard)   | Compare daily, weekly or monthly spending, see category shares and open recent orders.                                                            |
| [Orders](http://localhost:3000/orders)         | Search by product or order ID and inspect individual shipments, partial deliveries, cancellations and refunds.                                    |
| [Products](http://localhost:3000/products)     | Compare unit prices and quantities. Use **Edit family icon** or **Edit icon** to give a family or product its own image or emoji.                 |
| [Categories](http://localhost:3000/categories) | Create or edit categories with a built-in icon or your own image. Correct a product’s category, family or brand, and merge or archive categories. |
| [Reports](http://localhost:3000/reports)       | Preview and export a local A4 PDF. Choose any of **Spending overview**, **Category breakdown**, **Top products** and **Purchase quantities**.     |
| [Settings](http://localhost:3000/settings)     | Set preferences, manage local AI, review sync history and back up or restore your database.                                                       |

For custom icons, choose **Upload image** and select a PNG, JPEG or WebP file up to 5 MB. Check the preview and save. TrackMyExpense stores a 128 × 128 thumbnail in the local database. Your original file stays on your Mac.

### Why totals can differ

**Orders** shows the listed bill. **Total spent** counts delivered merchandise. Cancelled and out-of-stock items contribute zero. **Confirmed cash outflow** subtracts confirmed refunds from confirmed payments. A dash means the amount is unknown. See [how the totals are calculated](docs/expense-accounting.md).

If an invoice is missing from the default list, change **Orders → Known status** to **Unverified**. For an eligible invoice that arrived in full, choose **Confirm delivery**, check the amount and select **Mark delivered and paid**. You can do this without importing it again.

## Local AI

Ollama can suggest categories, brands and product families. You can import orders, categorise products by hand and generate reports with Ollama offline.

1. If you want automatic classification, install and open Ollama on this Mac. Run `ollama list` in Terminal.
2. If `qwen3:4b` is missing, download it once with `ollama pull qwen3:4b`. This step needs internet access.
3. Open **Settings → Local AI**, refresh the connection badge and select an installed local model. Enable **Classify after imports** for new purchases or click **Classify missing** for existing products.
4. Review remaining items in **Categories → Unclassified products**. Manual assignments take priority over later AI suggestions.

The backend sends screened product labels and active category choices to local Ollama, one job at a time. The app calculates prices and totals separately. See [classification and privacy](docs/ai-classification.md).

## Privacy

Document parsing, image recognition, classification and PDF generation run on your Mac. TrackMyExpense uses no hosted database, remote AI or analytics. Website scans contact Zepto and read visible order fields for a local preview. The app does not save merchant passwords, OTPs, session cookies or authentication tokens.

## Backups and restore

**Before an update or a category merge**, go to **Settings → Local storage → Back up database**. Use the folder button to find the snapshot.

| Local file or folder               | Contents                                                                           |
| ---------------------------------- | ---------------------------------------------------------------------------------- |
| `backend/prisma/trackmyexpense.db` | Default SQLite database with orders, products, settings and classification history |
| `backend/backups/trackmyexpense/`  | Dated backups and safety snapshots for the default database                        |
| `logs/service.log`                 | Output from the launcher-managed server                                            |

Backups contain private data and have no separate application encryption. Keep them in a private local folder. Original invoices and exported PDFs are separate files.

**Restoring replaces the current workspace.** Finish imports and classification, close extra tabs, choose **Restore backup**, select a compatible dated backup and type `RESTORE`. The app validates the file and creates a safety snapshot before replacing the data. Keep backup filenames intact and use the same database name and migration version. See the [recovery guide](docs/user-guide.md#backups-and-restore).

## Configuration and health checks

The servers listen on IPv4 loopback (`127.0.0.1`). During development, Vite forwards `/api` requests to Express. The Finder launcher serves the built frontend and API from one Express process and fixes the app ports at 3000 and 3001.

| Setting         | Default                           | Where to configure it                  |
| --------------- | --------------------------------- | -------------------------------------- |
| `FRONTEND_PORT` | `3000`                            | Both workspace environment files       |
| `BACKEND_PORT`  | `3001`                            | Both workspace environment files       |
| `OLLAMA_PORT`   | `11434`                           | `backend/.env`                         |
| `DATABASE_URL`  | `file:./prisma/trackmyexpense.db` | `backend/.env`, relative to `backend/` |

For custom development settings, copy the [backend](backend/.env.example) and [frontend](frontend/.env.example) examples. These commands preserve existing files.

```sh
cp -n backend/.env.example backend/.env
cp -n frontend/.env.example frontend/.env
```

Keep both app ports in sync and restart after edits. The companion requires exactly `http://localhost:3000`. For another local database use `file:./prisma/NAME.db` with letters, digits, underscores or hyphens in the name. Run migrations and seed that database before use. Keep secrets out of the frontend environment.

[System status](http://localhost:3000/status) refreshes every 15 seconds while open.

| Local check                                                             | Expected result                                                                                                                                                                                    |
| ----------------------------------------------------------------------- | -------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| [`GET /api/health`](http://localhost:3000/api/health)                   | Express returns `{"status":"ok"}` independently of SQLite and Ollama.                                                                                                                              |
| [`GET /api/health/database`](http://localhost:3000/api/health/database) | Prisma can read the migrated metadata table. An unavailable database returns HTTP 503.                                                                                                             |
| [`GET /api/health/ollama`](http://localhost:3000/api/health/ollama)     | Checks the exact `qwen3:4b` tag even if you chose another model. A missing tag returns HTTP 200 with `modelAvailable: false`. An unreachable service returns HTTP 503 with `modelAvailable: null`. |

The Ollama check lists installed tags only. It never downloads, loads or runs a model.

## Troubleshooting

| Symptom                          | What to try                                                                                                                                                               |
| -------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Finder opens a text editor       | From the project root run `chmod +x TrackMyExpense.command StopTrackMyExpense.command`, then reopen the launcher.                                                         |
| Port in use or app will not open | Check the launcher window and `logs/service.log`. Stop the other run mode. To identify listeners, run `lsof -nP -iTCP:3000 -iTCP:3001 -iTCP:11434 -sTCP:LISTEN`.          |
| SQLite shows **Offline**         | Stop the app, verify `DATABASE_URL` and run `npm run db:migrate` from the root. Restart and check System status. Preserve the database and its journals.                  |
| A PDF or image fails to import   | Check that the PDF is unlocked and copyable. Verify the Apple tools and rebuild the reader with `npm run reader -w backend`.                                              |
| The dashboard looks empty        | Check the selected period, **Import from**, skipped entries in **Sync history** and the **Unverified** filter in Orders. Confirming a preview saves only selected orders. |
| Products remain unclassified     | Check `ollama list` and the selected model. Try **Settings → Local AI → Retry failed** or review the products in Categories.                                              |

See the [troubleshooting guide](docs/troubleshooting.md) for Chrome access, interrupted imports, report exports and recovery.

## Project structure

| Directory                  | Responsibility                                                                                                       |
| -------------------------- | -------------------------------------------------------------------------------------------------------------------- |
| [`frontend/`](frontend/)   | React, Vite, Tailwind CSS, shadcn/ui, Lucide, React Router, TanStack Query and Recharts                              |
| [`backend/`](backend/)     | Node.js, Express, Prisma 7, SQLite, Selenium, Swift with PDFKit and Vision, local Ollama and Puppeteer PDF rendering |
| [`shared/`](shared/)       | TypeScript and Zod contracts, exact currency and quantity utilities shared across workspaces                         |
| [`extension/`](extension/) | Optional Chrome Manifest V3 companion and its Zepto page reader                                                      |
| [`scripts/`](scripts/)     | macOS launcher and extension packaging utilities                                                                     |
| [`docs/`](docs/)           | Operating guides and technical decisions. Design mockups stay local in `design/`.                                    |

Merchant readers turn recognised fields into a common [order contract](shared/src/imports.ts). After preview and confirmation, the backend writes one order per transaction. It preserves stable identities, historical line details and manual corrections. Monetary values use integer paise internally and decimal integer strings in JSON. Only the backend accesses SQLite and Ollama.

### Command reference

Run commands from the project root. Use the single root lockfile and install new dependencies in their owning workspace with `npm install -w <workspace> <package>`.

| Command                                        | Purpose                                                                     |
| ---------------------------------------------- | --------------------------------------------------------------------------- |
| `npm run dev`                                  | Run the full development workspace.                                         |
| `npm run dev:frontend` / `npm run dev:backend` | Start one service. Restart it after shared contract changes.                |
| `npm run db:generate`                          | Regenerate the Prisma client after installation or a schema change.         |
| `npm run db:migrate`                           | Create the database file if needed and apply pending checked-in migrations. |
| `npm run db:seed`                              | Insert missing reference records while preserving existing edits.           |
| `npm run db:studio`                            | Open the database in Prisma Studio using the local URL printed in Terminal. |
| `npm run build` / `npm run build:extension`    | Build all workspaces or just the unpacked extension.                        |
| `npm run format`                               | Apply Prettier to the workspace.                                            |

To preview a build, stop the launcher and development servers, run `npm run build`, then start `npm start -w backend` and `npm run preview -w frontend` in separate terminals.

Before handing off changes, run the project checks and verify affected behaviour locally without real purchase data.

```sh
npm run format:check
npm run lint
npm run typecheck
npm run build
```

For implementation details, see [database design](docs/database-design.md), [import and duplicate handling](docs/import-strategy.md), [quantity normalisation](docs/quantity-normalisation.md) and [project conventions](AGENTS.md).
