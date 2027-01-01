# Chrome companion

The main **Sync Zepto** button uses Selenium without pairing. For an existing signed-in Chrome session, **Scan this window with the companion** starts a scan from the paired TrackMyExpense tab. It checks orders in the same Chrome window and sends recognised fields to a local preview. You choose which orders to save. There is no scheduled scan.

[Zepto’s Terms of Use, section 10.4](https://www.zepto.com/s/terms-of-service) restrict automated collection. Use this feature only with permission. **Import documents** works independently of Chrome.

## Update an existing installation

1. Start the updated app. Go to `chrome://extensions` and click the circular **Reload** icon on TrackMyExpense. Verify **1.1.7**. If upgrading from 1.0.0, review the new site access before enabling it.
2. Refresh [Settings](http://localhost:3000/settings) and pair again using the instructions below. Each full page reload clears pairing. You can also use **Disconnect** in Settings.

## First installation

1. Double-click `TrackMyExpense.command` or, if the app is already running, run `npm run build:extension` from the project root.
2. Open `chrome://extensions` in Chrome and enable **Developer mode**.
3. Click **Load unpacked**. Open the TrackMyExpense project folder, select the `dist` folder inside `extension` and choose **Select**.
4. Pin TrackMyExpense from the Extensions menu and refresh any open workspace tabs.

## Pair and sync

1. Keep [Settings](http://localhost:3000/settings) active. Click the TrackMyExpense extension icon. Enter its six-digit code in **Zepto sync** on this same tab and click **Pair**. A code lasts two minutes with five attempts. Reopen the popup for a fresh code after expiry.
2. Open Zepto’s **Orders** page in the same Chrome window and sign in on Zepto if needed. You can also open individual order details. The app never asks for your Zepto credentials.
3. Return to the paired tab. Click **Scan this window with the companion** in Settings or **Sync Zepto** in the extension popup. The scan checks up to 30 entries, prioritising open details. It follows rendered order links one at a time in temporary tabs. For a card without a link, the companion tries to open its unique **Placed at** label in a temporary copy of Orders. To limit the scan to specific details, keep the history page in another window.
4. Check the date, items, prices, delivery status and warnings. Select matching records and choose **Confirm import**. **Discard preview** drops the pending batch. The popup also shows progress and offers cancellation.

If Chrome offers **Open workspace**, check that the active tab is on `http://localhost:3000`. Custom ports and numeric loopback addresses do not enable pairing. If no orders appear, check the extension's site access and open individual details in the same window. Only loaded entries are discoverable. Ambiguous cards, unloaded pages and unrecognised layouts may be skipped. Review each partial record. An unreadable page or an empty preview does not indicate that your history has been imported.

## If the scan stops

The warning identifies the order history tab, individual detail tab or linked page that stopped the scan. Count tab positions from the left, starting at one. A scan warning means the paired workspace reached the reader. Keep the workspace open while checking the indicated Zepto page. Follow any sign-in, verification or rate-limit instructions on Zepto. A loading timeout can occur even if another tab looks ready. See [troubleshooting](troubleshooting.md) for page and permission issues.

## Access boundary

Only the workspace gets a persistent content script. Pairing is held in tab memory. The extension uses `scripting` and HTTPS access to `www.zepto.com` and `zepto.com`. On a paired request, it checks the top-level origin and path before reading rendered order fields. It does not request broad tabs, cookies, storage, browser history or webRequest permissions. It does not call merchant APIs, inspect private traffic or interact with login screens. Only the order fields described in the [import strategy](import-strategy.md) go to the paired tab. No raw HTML goes to the app.
