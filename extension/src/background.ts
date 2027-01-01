import {
  readZeptoPage,
  type PageResult,
  type StopReason,
  type ZeptoOrder,
  type HistoryEntry,
} from './zepto.js';

chrome.runtime.onMessage.addListener((message, sender) => {
  if (sender.url === chrome.runtime.getURL('popup.html') && message === 'open')
    void chrome.tabs.create({ url: 'http://localhost:3000/settings' });
});
const hosts = ['https://www.zepto.com', 'https://zepto.com'];
const limit = 30;
const pause = (ms: number) => new Promise<void>((resolve) => setTimeout(resolve, ms));
const pathOf = (raw?: string) => {
  if (!raw) return '';
  const url = new URL(raw);
  return hosts.includes(url.origin) && !url.username && !url.password
    ? url.pathname.replace(/\/$/, '')
    : '';
};
type Detail =
  | { path: string; tabId: number; index: number; source?: HistoryEntry }
  | { path: string; source: HistoryEntry };
const orderPath = /^\/order\/[\w-]{1,120}$/;
const guidance: Record<StopReason | 'loading', string> = {
  'sign-in': 'Zepto is showing a sign-in prompt. Finish signing in on Zepto before syncing.',
  verification: 'Zepto is showing a verification prompt. Follow the instructions on Zepto.',
  limited: 'Zepto is limiting requests. Sync stopped. Wait for Zepto to allow access again.',
  denied: 'Zepto denied access. Sync stopped. Follow the instructions on Zepto.',
  navigation:
    'The tab left the expected order page. Open Orders on Zepto and check the page before syncing.',
  permission:
    'Chrome has not granted access to this site. Check TrackMyExpense under Extensions → Details → Site access.',
  closed: 'The tab was closed or unloaded. Open the order page and keep it open during sync.',
  unavailable:
    'Chrome could not run the reader. Check the extension’s site access and refresh the Zepto tab.',
  loading:
    'The order page did not finish rendering in time. Open the tab and wait for the order details to appear.',
};
function problem(result: PageResult, label: string) {
  if (result.kind === 'stop') return label + ' — ' + guidance[result.reason];
  if (result.kind === 'loading') return label + ' — ' + guidance.loading;
}

async function read(
  tabId: number,
  path: string,
  signal: AbortSignal,
  source?: HistoryEntry,
  temporary?: { path: string; touched: boolean },
): Promise<PageResult> {
  // Wait for the page to render. No page refreshes, request retries or API calls.
  const deadline = Date.now() + 15000;
  let readySince = 0;
  let opening = false;
  while (Date.now() < deadline) {
    signal.throwIfAborted();
    const tab = await chrome.tabs.get(tabId).catch(() => undefined);
    if (!tab || tab.discarded) return { kind: 'stop', reason: 'closed' };
    if (temporary && (temporary.touched || tab.active || tab.pinned))
      return { kind: 'stop', reason: 'navigation' };
    if (!tab.pendingUrl && (tab.url || tab.status === 'complete')) {
      if (!tab.url) return { kind: 'stop', reason: 'unavailable' };
      if (opening && temporary) {
        const next = pathOf(tab.url);
        if (next === path) {
          await pause(400);
          continue;
        }
        if (
          !orderPath.test(next) ||
          !source ||
          new URL(tab.url).origin !== new URL(source.url).origin
        )
          return { kind: 'stop', reason: 'navigation' };
        path = temporary.path = next;
        opening = false;
        readySince = 0;
      }
      if (pathOf(tab.url) !== path) return { kind: 'stop', reason: 'navigation' };
      signal.throwIfAborted();
      // An interactive document can show the entire order while images are still loading.
      const frames = await chrome.scripting
        .executeScript({
          target: { tabId },
          func: readZeptoPage,
          args: [path, source ?? null],
          injectImmediately: true,
        })
        .catch(() => undefined);
      const result = frames?.[0]?.result;
      if (!result) {
        const allowed = await chrome.permissions.contains({
          origins: [new URL(tab.url).origin + '/*'],
        });
        return { kind: 'stop', reason: allowed ? 'unavailable' : 'permission' };
      }
      if (result.kind === 'opening') {
        opening = true;
        await pause(400);
        continue;
      }
      if (
        result.kind === 'stop' ||
        (result.kind === 'order' &&
          !result.incomplete &&
          !result.order.summaryOnly &&
          result.detailsReady) ||
        (result.kind === 'history' && result.entries.length)
      )
        return result;
      if (result.kind !== 'loading') {
        if (!readySince) readySince = Date.now();
        const wait = result.kind === 'order' && result.order.summaryOnly ? 10000 : 4000;
        if (Date.now() - readySince >= wait || Date.now() + 600 >= deadline) return result;
      }
    }
    await pause(600);
  }
  return opening ? { kind: 'unreadable', missing: 'card' } : { kind: 'loading' };
}
async function visit(detail: Detail, windowId: number, signal: AbortSignal) {
  if ('tabId' in detail) return read(detail.tabId, detail.path, signal, detail.source);
  if (pathOf(detail.source.url) !== detail.path) throw new Error();
  await pause(1800);
  signal.throwIfAborted();
  const tab = await chrome.tabs.create({ windowId, active: false, url: detail.source.url });
  const id = tab.id!;
  const temporary = { path: detail.path, touched: false };
  const activated = (info: chrome.tabs.OnActivatedInfo) => {
    if (info.tabId === id) temporary.touched = true;
  };
  chrome.tabs.onActivated.addListener(activated);
  try {
    return await read(id, detail.path, signal, detail.source, temporary);
  } finally {
    const current = await chrome.tabs.get(id).catch(() => undefined);
    chrome.tabs.onActivated.removeListener(activated);
    if (
      current &&
      !temporary.touched &&
      !current.active &&
      !current.pinned &&
      current.windowId === windowId &&
      pathOf(current.pendingUrl || current.url) === temporary.path
    )
      await chrome.tabs.remove(id).catch(() => undefined);
  }
}
async function collect(port: chrome.runtime.Port, windowId: number, signal: AbortSignal) {
  const send = (type: string, text: string, orders?: ZeptoOrder[], offerOrders = false) => {
    signal.throwIfAborted();
    port.postMessage({ type, text, orders, offerOrders });
  };
  send('scanning', 'Looking for Zepto orders in this window…');
  const tabs = await chrome.tabs.query({
    windowId,
    url: hosts.flatMap((h) => [h + '/account/orders*', h + '/order/*']),
  });
  const details = new Map<string, Detail>();
  const histories: { id: number; index: number }[] = [];
  for (const tab of tabs) {
    if (tab.id == null || tab.discarded) continue;
    const path = pathOf(tab.url);
    if (orderPath.test(path)) details.set(path, { path, tabId: tab.id, index: tab.index });
    if (path === '/account/orders') histories.push({ id: tab.id, index: tab.index });
  }
  if (!histories.length && !details.size) {
    if (tabs.some((tab) => tab.discarded)) return send('scan-error', guidance.closed);
    const granted = await Promise.all(
      hosts.map((h) => chrome.permissions.contains({ origins: [h + '/*'] })),
    );
    if (!granted.some(Boolean)) return send('scan-error', guidance.permission);
    return send(
      'scan-error',
      'Open Orders in a signed-in Zepto tab in this Chrome window. Check the extension’s site access, then try again.',
      undefined,
      true,
    );
  }
  let ambiguous = 0;
  for (const { id, index } of histories) {
    if (details.size > limit) break;
    const label = 'Zepto Orders in tab ' + (index + 1);
    send('scanning', 'Checking ' + label + '…');
    const list = await read(id, '/account/orders', signal);
    const issue = problem(list, label);
    if (issue) return send('scan-error', issue);
    if (list.kind !== 'history') continue;
    ambiguous += list.ambiguous;
    for (const source of list.entries) {
      const path = pathOf(source.url);
      if (orderPath.test(path)) {
        const existing = details.get(path);
        if (!existing) details.set(path, { path, source });
        else if (!existing.source?.date) existing.source = source;
      } else if (path === '/account/orders' && source.date && source.total) {
        details.set(source.date + '|' + source.total, { path, source });
      }
    }
  }
  if (!details.size)
    return send(
      'scan-error',
      'Could not identify unique order cards. Open individual order details in this window, then retry.',
    );
  const batch = Array.from(details.values()).slice(0, limit);
  const found = new Map<string, ZeptoOrder>();
  const missing = { date: 0, lines: 0, layout: 0, card: ambiguous, conflict: 0, loading: 0 };
  for (const [i, detail] of batch.entries()) {
    send('scanning', 'Reading Zepto order ' + (i + 1) + ' of ' + batch.length + '…');
    const result = await visit(detail, windowId, signal);
    if (result.kind === 'loading') {
      missing.loading++;
      continue;
    }
    const issue = problem(
      result,
      'index' in detail
        ? 'Order details in tab ' + (detail.index + 1)
        : 'Linked order ' + (i + 1) + ' of ' + batch.length,
    );
    if (issue) return send('scan-error', issue);
    if (result.kind === 'order' && !found.has(result.order.key)) {
      if (result.incomplete) missing.lines++;
      else found.set(result.order.key, result.order);
    } else if (result.kind === 'unreadable') missing[result.missing]++;
  }
  const pages = (count: number) => count + (count === 1 ? ' page' : ' pages');
  const skipped = [
    missing.loading &&
      pages(missing.loading) +
        ' timed out. Use Sync Zepto in the app to scan in a visible Chrome window.',
    missing.date &&
      'Could not read Order Placed at on ' +
        pages(missing.date) +
        '. Keep the matching Orders list open in the same window.',
    missing.card &&
      'Could not open ' +
        missing.card +
        ' individual order(s) from the list. Open their details in separate tabs.',
    missing.conflict && 'Conflicting placement dates on ' + pages(missing.conflict) + '.',
    missing.lines &&
      'Could not match products to quantities and line prices on ' + pages(missing.lines) + '.',
    missing.layout && 'Unsupported layout on ' + pages(missing.layout) + '.',
  ]
    .filter(Boolean)
    .join(' ');
  const orders = Array.from(found.values());
  if (!orders.length)
    return send(
      'scan-error',
      skipped + ' No data saved. Check that order details are expanded, or import a saved invoice.',
    );
  const notice = [
    skipped,
    details.size > limit ? 'Only the first 30 orders were scanned.' : '',
    'Check quantities and prices. The page may show only part of an order.',
  ]
    .filter(Boolean)
    .join(' ');
  send('scan-result', notice, orders);
}
let busy = false;
chrome.runtime.onConnect.addListener((port) => {
  const sender = port.sender;
  if (
    port.name !== 'zepto' ||
    sender?.id !== chrome.runtime.id ||
    sender.frameId !== 0 ||
    sender.tab?.windowId == null ||
    !sender.url ||
    new URL(sender.url).origin !== 'http://localhost:3000'
  ) {
    port.disconnect();
    return;
  }
  if (busy) {
    port.postMessage({
      type: 'scan-error',
      text: 'Another Zepto scan is running. Please wait for it to finish.',
    });
    return;
  }
  const controller = new AbortController();
  port.onDisconnect.addListener(() => controller.abort());
  busy = true;
  void collect(port, sender.tab.windowId, controller.signal)
    .catch(() => {
      if (!controller.signal.aborted)
        port.postMessage({
          type: 'scan-error',
          text: 'Cannot read the Zepto tab. Check site access and keep the order page open.',
        });
    })
    .finally(() => {
      busy = false;
    });
});
