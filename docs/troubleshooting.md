# Troubleshooting

## Startup and ports

Run `node -v` and `npm -v`. The supported versions are Node 24.11+ within 24.x and npm 11. The launchers look for Homebrew under `/opt/homebrew` and prepend its Node 24 directory. Check `logs/service.log` and the launcher window for startup errors. If Finder opens a text editor, check file permissions with `ls -l *.command` and restore them with `chmod +x TrackMyExpense.command StopTrackMyExpense.command`.

Check listeners with `lsof -nP -iTCP:3000 -iTCP:3001 -iTCP:11434 -sTCP:LISTEN`. Stop a development session from its terminal. The stop command checks a recorded PID, absolute server path and launch token. It leaves unrelated processes alone. The [status page](http://localhost:3000/status) checks the API, database and default Ollama model. Keep the browser on the configured frontend origin. Opening the backend port directly cannot authorise edits.

If dependencies changed, stop the app and run `npm ci`, `npm run db:generate`, `npm run db:migrate`, `npm run db:seed` and `npm run build`. The first install can need network access. For Swift compilation install Apple's Command Line Tools with `xcode-select --install`. Build only the reader with `npm run reader -w backend`.

## Import problems

**Sync Zepto** opens a separate Chrome window. If Chrome does not start, check that Google Chrome is in `/Applications` and Selenium Manager can download the matching ChromeDriver. If prompted, sign in directly on Zepto within five minutes. Complete location selection and open **Profile → Orders** if the page stays on Home. Leave this window open. A skipped order appears in the local preview warnings. Check the number of orders and the **Import from** date. Closing the TrackMyExpense dialog before review cancels the scan.

**Entries found** counts list entries. An entry may still lack a readable placement date or product list. The preview groups skips by reason and shows reviewable orders above duplicates. The number on **Confirm import** counts selected orders. Tick a reviewed order to enable the button. If the preview was created before an update, discard it, refresh the workspace and run a fresh scan.

**Sync Zepto** clicks **Load More** automatically for each batch. Leave the temporary window open while the count grows. If the count stalls, the preview tells you whether the reader could find and click the button or whether the list stayed unchanged. Check for a prompt covering the panel in Chrome.

If the delivery count looks low, compare the oldest date in the preview with the earliest order you expect. Check skipped entries by placement date and look under **Orders → Unverified** as well. After confirmation, **Settings → Sync history** distinguishes entries found from those saved. Excluded entries can include unreadable pages, duplicates and unchecked records.

For the optional [paired Chrome companion](extension-setup.md), reload the extension in Chrome, check version 1.1.7, refresh the workspace and pair that exact tab.

- For a site access error, check **Chrome Extensions → TrackMyExpense → Details → Site access** for the Zepto domain in use.
- For a loading or navigation issue, check the tab specified in the warning. Wait until order details are visible. A linked order number refers to its position in the scan. If history has no accessible links, open individual details in the same window.
- If a sign-in, verification or rate-limit message appears, stop and follow the site's instructions.
- For a missing date or item warning, expand the order details and check that **Order Placed at** has loaded. Leave the matching **Orders** list open in another tab of that window if the date appears only there. Only successfully recognised orders appear in the preview. Check the cutoff and use **Import documents** for supported files.

Check the [format guide](import-strategy.md), cutoff, permitted size and stable order and line keys. Retry a smaller batch. A rejected scan may be missing a clear order number, date or item table. Use a text-based invoice or compatible export if available. Encrypted, copy-restricted and unsupported PDFs are rejected. Never upload receipts to an online converter. An expired preview requires selecting the files again. Closing the app mid-import can leave some orders committed. Reimport the same files and review duplicates.

A missing extension does not prevent import. For pairing problems see [Chrome setup](extension-setup.md). For queued or failed work see [local classification](ai-classification.md). If the model is unavailable, categorise manually or retry after starting Ollama.

## Reports and storage

PDF export expects the standard macOS Google Chrome installation in `/Applications`. Check that a download folder is writable and there is free space. The app displays only compatible filename patterns for backups. It validates compatibility at restore time. A damaged, incompatible or renamed file may be refused. Do not bypass validation or reset the database. Keep the current file and any journals, preserve the safety copy and use the matching application version. If a restore reports busy, wait for classification or sync to finish and retry.
