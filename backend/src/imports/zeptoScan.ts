import { setTimeout as pause } from 'node:timers/promises';
import { error, WebElement, type WebDriver } from 'selenium-webdriver';
import { z } from 'zod';
import { LocalError } from '../api/common.js';
import { pageSchema } from './adapter.js';
import { localChrome } from './selenium.js';

const history = '/account/orders';
const ordersUrl = 'https://www.zepto.com' + history;
const orderPath = /^\/order\/([\w-]{1,120})$/;
const maxOrders = 300;
const entry = z.strictObject({
  url: z
    .string()
    .regex(
      /^https:\/\/(?:www\.)?zepto\.com\/(?:account\/orders|order\/[\w-]{1,120}\/?(?:\?isArchived=(?:true|false))?)$/,
    ),
  date: z.string().max(60).optional(),
  total: z.string().max(40).optional(),
  status: z.enum(['DELIVERED', 'CANCELLED']).optional(),
  refundCompleted: z.literal(true).optional(),
});
type Entry = z.infer<typeof entry>;
const page = z.discriminatedUnion('kind', [
  z.object({
    kind: z.literal('history'),
    entries: z.array(entry).max(301),
    ambiguous: z.int().nonnegative(),
    advanced: z.boolean(),
    end: z.boolean(),
    pager: z.enum(['missing', 'ambiguous', 'disabled', 'covered']).optional(),
  }),
  z.object({
    kind: z.literal('order'),
    order: pageSchema,
    incomplete: z.boolean(),
    detailsReady: z.boolean(),
  }),
  z.object({ kind: z.literal('stop'), reason: z.string().max(30) }),
  z.object({
    kind: z.literal('unreadable'),
    missing: z.enum(['date', 'lines', 'layout', 'card', 'conflict']),
    lineIssue: z.enum(['heading', 'units', 'price']).optional(),
  }),
  z.object({ kind: z.literal('loading') }),
  z.object({ kind: z.literal('opening') }),
]);
const restrictions = new Map([
  ['limited', 'Zepto is limiting requests. Try again later.'],
  ['denied', 'Zepto declined access. The scan stopped.'],
  ['verification', 'Zepto needs verification. Complete it on Zepto before starting another scan.'],
  ['outside', 'The browser left Zepto. The scan stopped.'],
  ['navigation', 'The browser left the expected order page. The scan stopped.'],
  ['sign-in', 'Zepto needs you to sign in again.'],
  ['login', 'Zepto needs you to sign in again.'],
]);
function stop(reason: string): never {
  throw new LocalError(restrictions.get(reason) ?? 'The order page is no longer available.');
}
type Progress = (message: string) => void;
type Mode = 'list' | 'advance' | 'rewind' | 'locate' | 'detail' | 'wheel' | 'more';
const paginationIssues = {
  missing: 'No Load More control was found below the last order.',
  ambiguous: 'More than one Load More control appeared below the orders.',
  disabled: 'Load More stayed disabled.',
  covered: 'Chrome could not click Load More in the Orders panel.',
  unchanged: 'Clicking Load More did not reveal any new orders.',
};
type PageIssue = keyof typeof paginationIssues;
const pathOf = (source: Entry) => new URL(source.url).pathname.replace(/\/$/, '');
function cardKey(source: Entry) {
  return source.date?.includes('T') && source.total ? source.date + '|' + source.total : undefined;
}

class ZeptoSession {
  constructor(
    private driver: WebDriver,
    private signal: AbortSignal,
    private progress: Progress,
    private screenScript: string,
    private readerScript: string,
  ) {}

  wait(ms: number) {
    return pause(ms, undefined, { signal: this.signal });
  }

  async screen(signingIn = false, openLogin = false) {
    this.signal.throwIfAborted();
    const state = await this.driver.executeScript<string>(this.screenScript, openLogin);
    if (restrictions.has(state) && !(signingIn && state === 'login')) stop(state);
    return state;
  }

  async read(path: string, mode: Mode, source?: Entry, signingIn = false, expectedCount?: number) {
    this.signal.throwIfAborted();
    // Serialize in Chrome so absent optional fields stay absent across WebDriver.
    const json = await this.driver.executeScript<string | WebElement>(
      this.readerScript,
      path,
      source ?? null,
      mode,
      expectedCount ?? null,
    );
    if (mode === 'more' && json instanceof WebElement) {
      this.signal.throwIfAborted();
      try {
        await json.click();
        return { kind: 'paged' as const };
      } catch (e) {
        if (
          e instanceof error.StaleElementReferenceError ||
          e instanceof error.ElementClickInterceptedError ||
          e instanceof error.ElementNotInteractableError
        )
          return { kind: 'blocked' as const };
        throw e;
      }
    }
    if (mode === 'locate' && json instanceof WebElement) {
      this.signal.throwIfAborted();
      await json.click();
      return { kind: 'opening' as const };
    }
    if (mode === 'wheel' && json instanceof WebElement) {
      this.signal.throwIfAborted();
      // The installed driver supports wheel actions, but its TypeScript
      // declarations omit scroll(). Retain DOM scrolling on older drivers.
      const actions = this.driver.actions({ async: true });
      if ('scroll' in actions && typeof actions.scroll === 'function') {
        try {
          actions.scroll(0, 0, 0, 480, json, 300);
          await actions.perform();
        } catch (e) {
          if (!(
            e instanceof error.StaleElementReferenceError ||
            e instanceof error.MoveTargetOutOfBoundsError ||
            e instanceof error.UnsupportedOperationError
          ))
            throw e;
        }
      }
      return;
    }
    if (typeof json !== 'string' || json.length > 1024 * 1024) return;
    const parsed = page.safeParse(JSON.parse(json));
    if (!parsed.success) return;
    if (parsed.data.kind === 'stop') {
      if (signingIn && parsed.data.reason === 'sign-in') return;
      stop(parsed.data.reason);
    }
    return parsed.data;
  }

  async signIn() {
    this.progress('Opening Zepto Orders in the new Chrome window…');
    await this.driver.get(ordersUrl);
    const deadline = Date.now() + 5 * 60000;
    let opened = false,
      redirected = false,
      lastPrompt = '';
    while (Date.now() < deadline) {
      const state = await this.screen(true, !opened);
      if (state === 'opened' || state === 'login') opened = true;
      const prompt =
        state === 'opened' || state === 'login'
          ? 'Sign in directly on Zepto in the new Chrome window. Complete any OTP and location prompts there.'
          : state === history
            ? 'Waiting for order cards to appear. Complete any prompts in the new Chrome window.'
            : 'Finish signing in on Zepto. If you are on Home, choose Profile → Orders.';
      if (prompt !== lastPrompt) {
        this.progress(prompt);
        lastPrompt = prompt;
      }
      if (state === history) {
        const list = await this.read(history, 'list', undefined, true);
        if (list?.kind === 'history' && list.entries.length) return;
      }
      if (state === 'signed-in' && !redirected) {
        redirected = true;
        await this.driver.get(ordersUrl);
      }
      await this.wait(900);
    }
    throw new LocalError(
      'No readable order history appeared within five minutes. Check sign-in and open Orders in the Selenium window.',
    );
  }

  // Returning from a detail page can reset Orders to the initial batch.
  // Discovery and card lookup both need to follow the same pagination.
  traversal() {
    const seen = new Set<string>();
    let attempts = 0,
      clickedAt = 0,
      stationary = 0;
    return async (
      list: Extract<z.infer<typeof page>, { kind: 'history' }>,
      report?: Progress,
    ): Promise<'continue' | 'end' | PageIssue> => {
      if (list.end) return 'end';
      let grew = false;
      for (const entry of list.entries) {
        const path = pathOf(entry);
        const key = cardKey(entry);
        if (!seen.has(path) && (!key || !seen.has(key))) grew = true;
        if (path !== history) seen.add(path);
        if (key) seen.add(key);
      }
      if (grew) {
        // Let the new batch settle. Reordering old cards or temporarily
        // removing them while loading does not count as progress.
        attempts = clickedAt = stationary = 0;
        return 'continue';
      }
      if (attempts && Date.now() - clickedAt < 8000) return 'continue';
      if (attempts >= 2) return 'unchanged';

      // Look for the rendered button even while the inner panel can still
      // scroll. Chrome scrolls it into view before the native click.
      const more = await this.read(history, 'more', undefined, false, list.entries.length);
      if (more?.kind === 'paged') {
        attempts++;
        clickedAt = Date.now();
        stationary = 0;
        report?.(
          attempts === 1
            ? 'Clicked Load More. Waiting for older orders…'
            : 'No new orders appeared. Retrying Load More once…',
        );
        return 'continue';
      }
      if (more?.kind === 'history' && (more.end || more.entries.length !== list.entries.length))
        return 'continue';
      const issue = more?.kind === 'history' ? (more.pager ?? 'missing') : 'covered';
      if (issue === 'missing') {
        const next = await this.read(history, 'advance');
        if (
          next?.kind !== 'history' ||
          next.advanced ||
          next.entries.length !== list.entries.length
        )
          return 'continue';
        if (stationary === 2) await this.read(history, 'wheel');
      }
      if (++stationary < 10) return 'continue';
      return attempts && issue === 'missing' ? 'unchanged' : issue;
    };
  }

  async discover(cutoff: string) {
    const found = new Map<string, Entry>();
    const linked = new Set<string>();
    const conflicts = new Set<string>();
    let ambiguous = 0,
      oldest: string | undefined,
      capped = false;
    const deadline = Date.now() + 90000;
    this.progress('Waiting for Zepto Orders to load…');
    const advance = this.traversal();
    await this.read(history, 'rewind');
    while (Date.now() < deadline) {
      const state = await this.screen();
      if (state !== history) {
        if (state === 'loading') {
          await this.wait(600);
          continue;
        }
        stop('navigation');
      }
      const result = await this.read(history, 'list');
      if (result?.kind !== 'history' || !result.entries.length) {
        await this.wait(800);
        continue;
      }
      const before = found.size;
      let older = false;
      ambiguous = Math.max(ambiguous, result.ambiguous);
      for (const source of result.entries) {
        const path = pathOf(source);
        const card = cardKey(source);
        const key = path === history ? card : path;
        if (!key || conflicts.has(key)) continue;
        // A card can acquire its anchor after the initial render. Prefer
        // that path and never click a second copy of the same list label.
        if (path === history) {
          if (linked.has(key)) continue;
        } else if (card) {
          linked.add(card);
          found.delete(card);
        }
        if (source.date && source.date.slice(0, 10) < cutoff) {
          found.delete(key);
          older = true;
          continue;
        }
        if (source.date && (!oldest || source.date < oldest)) oldest = source.date.slice(0, 10);
        if (found.size >= maxOrders && !found.has(key)) {
          capped = true;
          break;
        }
        const previous = found.get(key);
        // A later scroll can leave only the overlay link mounted.
        if (previous?.date && source.date && previous.date !== source.date) {
          if (previous.date.slice(0, 10) === source.date) source.date = previous.date;
          else if (source.date.slice(0, 10) !== previous.date) {
            conflicts.add(key);
            found.delete(key);
            ambiguous = Math.max(ambiguous, conflicts.size);
            continue;
          }
        }
        found.set(key, { ...previous, ...source });
      }
      if (found.size !== before)
        this.progress('Found ' + found.size + ' entries. Checking for older orders…');
      // A pinned or out-of-sequence old order is not a page boundary.
      const lastDate = result.entries.at(-1)?.date?.slice(0, 10);
      if ((older && lastDate && lastDate < cutoff) || capped)
        return { found, ambiguous, capped, oldest };
      const stateAfterScroll = await advance(result, (message) => {
        this.progress('Found ' + found.size + ' entries. ' + message);
      });
      if (stateAfterScroll !== 'continue')
        return {
          found,
          ambiguous,
          capped,
          oldest,
          issue: stateAfterScroll === 'end' ? undefined : stateAfterScroll,
        };
      await this.wait(1000);
    }
    if (!found.size)
      throw new LocalError(
        'No orders appeared. Finish sign-in and check that Zepto shows your order history.',
      );
    return { found, ambiguous, capped: true, oldest };
  }

  async open(source: Entry): Promise<{ path: string; original?: string } | { issue: string }> {
    this.signal.throwIfAborted();
    const path = pathOf(source);
    if (path !== history) {
      await this.driver.get(source.url);
      return { path };
    }
    // Returning to Orders can either restore the last scroll offset or reset
    // the panel. First search the current view, then start from the top once.
    if ((await this.screen()) !== history) await this.driver.get(source.url);
    const deadline = Date.now() + 30000;
    let rewound = false;
    const advance = this.traversal();
    while (Date.now() < deadline) {
      const list = await this.read(history, 'list');
      if (list?.kind === 'history' && list.entries.length) {
        const matches = list.entries.filter((e) => cardKey(e) === cardKey(source));
        if (matches.length > 1) return { issue: 'ambiguous card' };
        const match = matches[0];
        if (match) {
          if (pathOf(match) !== history) return this.open(match);
          const original = await this.driver.getWindowHandle();
          const handles = await this.driver.getAllWindowHandles();
          try {
            const activated = await this.read(history, 'locate', match);
            if (activated?.kind !== 'opening') return { issue: 'card changed before opening' };
          } catch (e) {
            if (e instanceof error.StaleElementReferenceError) {
              await this.wait(500);
              continue;
            }
            if (
              e instanceof error.ElementClickInterceptedError ||
              e instanceof error.ElementNotInteractableError
            )
              return { issue: 'card was covered or inactive' };
            throw e;
          }
          const until = Date.now() + 15000;
          let switched = false;
          while (Date.now() < until) {
            await this.wait(400);
            if (!switched) {
              const added = (await this.driver.getAllWindowHandles()).filter(
                (h) => !handles.includes(h),
              );
              if (added.length > 1) stop('navigation');
              if (added[0]) {
                await this.driver.switchTo().window(added[0]);
                switched = true;
              }
            }
            const current = await this.screen();
            if (orderPath.test(current))
              return { path: current, original: switched ? original : undefined };
            if (current !== history && current !== 'loading') stop('navigation');
          }
          if (switched) stop('navigation');
          return { issue: 'card click did not open order details' };
        }
        if (!rewound) await this.read(history, 'rewind');
        else if ((await advance(list)) !== 'continue') break;
        rewound = true;
      }
      await this.wait(850);
    }
    return { issue: 'card could not be found again in Orders' };
  }

  async detail(path: string, source: Entry, label: string) {
    const deadline = Date.now() + 35000;
    let previous = '',
      stableSince = 0,
      issue = 'timed out',
      notified = false;
    while (Date.now() < deadline) {
      if (!notified && Date.now() > deadline - 25000) {
        this.progress(label + ' is still loading. If it stays incomplete, the scan will skip it.');
        notified = true;
      }
      const state = await this.screen();
      if (state === path) {
        const result = await this.read(path, 'detail', source);
        if (result?.kind === 'order') {
          const order = result.order;
          if (order.key !== orderPath.exec(path)?.[1]) stop('navigation');
          const version = JSON.stringify(order);
          if (result.incomplete) {
            issue = 'incomplete item count';
            previous = '';
          } else {
            if (previous !== version) stableSince = Date.now();
            // Give lazy detail panels time to supply their own evidence or
            // reveal a conflict before accepting fields from the list.
            const settle = order.summaryOnly
              ? 10000
              : result.detailsReady && order.status !== 'UNKNOWN'
                ? 700
                : 6000;
            if (Date.now() - stableSince >= settle) return { order };
            previous = version;
            issue = 'order details did not settle';
          }
        } else if (result?.kind === 'unreadable') {
          previous = '';
          issue = {
            date: 'missing placement date',
            conflict: 'conflicting placement dates',
            lines:
              result.lineIssue === 'heading'
                ? 'no readable item list or item count'
                : result.lineIssue === 'units'
                  ? 'no readable item quantities'
                  : 'could not match products to their line prices',
            layout: 'unrecognised layout',
            card: 'card did not open',
          }[result.missing];
        } else {
          previous = '';
          if (!result) issue = 'unsupported fields';
        }
      } else if (state !== 'loading') stop('navigation');
      await this.wait(750);
    }
    return { issue };
  }

  async collect(cutoff: string) {
    await this.signIn();
    const { found, ambiguous, capped, oldest, issue } = await this.discover(cutoff);
    const orders = new Map<string, z.infer<typeof pageSchema>>();
    const notices: string[] = [];
    const skipped = new Map<string, string[]>();
    let index = 0;
    let currentLabel = '';
    function skip(reason: string) {
      const indices = skipped.get(reason) ?? [];
      indices.push(currentLabel);
      skipped.set(reason, indices);
    }
    if (ambiguous)
      notices.push('Some order cards could not be matched to a unique link or placement label.');
    if (capped) notices.push('Order discovery reached its limit. Earlier orders may be missing.');
    if (issue && oldest !== cutoff)
      notices.push(
        paginationIssues[issue] +
          ' The scan could not verify coverage back to ' +
          cutoff +
          '. Older orders may be missing.',
      );
    for (const source of found.values()) {
      index++;
      currentLabel = String(index);
      if (source.date && Number.isFinite(Date.parse(source.date))) {
        const withTime = source.date.includes('T');
        const placed = new Date(source.date).toLocaleString('en-IN', {
          timeZone: 'Asia/Kolkata',
          day: 'numeric',
          month: 'short',
          ...(withTime ? ({ hour: 'numeric', minute: '2-digit' } as const) : {}),
        });
        currentLabel += ' (' + placed + ')';
      }
      const label = 'Entry ' + index + ' of ' + found.size;
      this.progress(label + ' · ' + orders.size + ' read');
      try {
        await this.wait(1600);
        const opened = await this.open(source);
        if ('issue' in opened) {
          skip(opened.issue);
          continue;
        }
        const result = await this.detail(opened.path, source, label);
        if (!result.order) skip(result.issue);
        else if (result.order.date.slice(0, 10) < cutoff) skip('before the import date');
        else if (orders.has(result.order.key)) skip('same order opened twice');
        else orders.set(result.order.key, result.order);
        if (pathOf(source) === history && index < found.size) {
          this.signal.throwIfAborted();
          if (opened.original) {
            await this.driver.close();
            await this.driver.switchTo().window(opened.original);
          } else await this.driver.navigate().back();
        }
      } catch (e) {
        this.signal.throwIfAborted();
        if (e instanceof error.TimeoutError) {
          skip('page timed out');
          continue;
        }
        if (e instanceof error.JavascriptError) {
          skip('page could not be read');
          continue;
        }
        notices.push(
          e instanceof LocalError
            ? e.message
            : 'Chrome closed or stopped responding during the scan.',
        );
        break;
      }
    }
    for (const [reason, indices] of skipped) {
      const which =
        indices.length > 16
          ? indices.length + ' entries'
          : (indices.length === 1 ? 'Entry ' : 'Entries ') + indices.join(', ');
      notices.push(which + ' skipped (' + reason + ').');
    }
    if (!orders.size)
      throw new LocalError(
        notices.slice(0, 3).join(' ') || 'No readable orders in the selected import period.',
      );
    return { orders: [...orders.values()], notices, discovered: found.size, oldest };
  }
}

export async function scanZepto(cutoff: string, signal: AbortSignal, progress: Progress) {
  const readerUrl = new URL('../../../extension/dist/zepto.js', import.meta.url);
  const { readZeptoPage, zeptoScreen } = await import(readerUrl.href);
  progress('Starting a temporary Chrome window…');
  const driver = await localChrome(signal);
  let closing: Promise<void> | undefined;
  const close = () => {
    closing ??= driver.quit().catch(() => undefined);
  };
  signal.addEventListener('abort', close, { once: true });
  try {
    signal.throwIfAborted();
    await driver.manage().setTimeouts({ pageLoad: 35000, script: 10000 });
    const session = new ZeptoSession(
      driver,
      signal,
      progress,
      'return (' + zeptoScreen.toString() + ')(arguments[0])',
      'const result = (' +
        readZeptoPage.toString() +
        ')(...arguments); return result.target ?? JSON.stringify(result)',
    );
    return await session.collect(cutoff);
  } finally {
    signal.removeEventListener('abort', close);
    close();
    await closing;
  }
}
