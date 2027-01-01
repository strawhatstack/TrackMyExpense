type Line = { name: string; quantity?: number; amount: string; pack?: string; outOfStock?: true };
export type HistoryEntry = {
  url: string;
  date?: string;
  total?: string;
  status?: 'DELIVERED' | 'CANCELLED';
  refundCompleted?: true;
};
type PagerIssue = 'missing' | 'ambiguous' | 'disabled' | 'covered';
export type ZeptoOrder = {
  key: string;
  number?: string;
  date: string;
  status: 'DELIVERED' | 'CANCELLED' | 'PARTIAL' | 'UNKNOWN';
  deliveredCount?: number;
  refundCompleted?: true;
  refundAmount?: string;
  summaryOnly?: true;
  items: Line[];
  total?: string;
  discount?: string;
  itemTotal?: string;
  redeemed?: string;
  deliveryFee?: string;
};
export type StopReason =
  | 'sign-in'
  | 'verification'
  | 'limited'
  | 'denied'
  | 'navigation'
  | 'permission'
  | 'closed'
  | 'unavailable';
export type PageResult =
  | {
      kind: 'history';
      entries: HistoryEntry[];
      ambiguous: number;
      advanced?: boolean;
      end?: boolean;
      pager?: PagerIssue;
    }
  | { kind: 'wheel'; target: Element }
  | { kind: 'pager'; target: HTMLElement }
  | { kind: 'opening'; target?: HTMLElement }
  | { kind: 'order'; order: ZeptoOrder; incomplete: boolean; detailsReady: boolean }
  | { kind: 'stop'; reason: StopReason }
  | { kind: 'loading' }
  | {
      kind: 'unreadable';
      missing: 'date' | 'lines' | 'layout' | 'card' | 'conflict';
      lineIssue?: 'heading' | 'units' | 'price';
    };

// Both the companion and the local WebDriver use this self-contained reader.
// Keep all helpers inside the function so it can be injected without page dependencies.
export function readZeptoPage(
  expected: string,
  source: HistoryEntry | null,
  mode?: 'list' | 'advance' | 'rewind' | 'locate' | 'detail' | 'more' | 'wheel',
  expectedCount?: number,
): PageResult {
  if (
    !['https://www.zepto.com', 'https://zepto.com'].includes(location.origin) ||
    location.pathname.replace(/\/$/, '') !== expected ||
    window !== top
  )
    return { kind: 'stop', reason: 'navigation' };
  if (!document.body || document.readyState === 'loading') return { kind: 'loading' };
  const shown = (el: Element) =>
    Array.from(el.getClientRects()).some((rect) => rect.width > 0 && rect.height > 0) &&
    el.checkVisibility({ checkOpacity: true, checkVisibilityCSS: true }) &&
    !el.closest('[hidden],[aria-hidden="true"]');
  // Order details and bill panels can be siblings of the main account panel.
  const root = document.body;
  const visible = (selector: string) => Array.from(document.querySelectorAll(selector)).some(shown);
  if (visible('input[type="password"],input[autocomplete="one-time-code"],input[type="tel"]'))
    return { kind: 'stop', reason: 'sign-in' };
  if (visible('iframe[title*="captcha" i]')) return { kind: 'stop', reason: 'verification' };
  function restriction(label: string, prompt: boolean): StopReason | undefined {
    if (
      /^(?:too many requests|rate limit|error\s+429|429\s+too many requests)\b/i.test(label) ||
      (prompt && label === '429')
    )
      return 'limited';
    if (
      /^(?:access denied|request blocked|forbidden|error\s+403|403\s+forbidden)\b/i.test(label) ||
      (prompt && label === '403')
    )
      return 'denied';
    if (/^(?:verify (?:your|you are)|captcha|are you (?:a )?human|security check)\b/i.test(label))
      return 'verification';
    if (
      /^(?:please (?:sign in|log ?in)|(?:sign in|log ?in) (?:to|with|required))\b/i.test(label) ||
      (prompt && /^(?:sign in|log ?in)\b/i.test(label))
    )
      return 'sign-in';
  }
  for (const el of Array.from(
    document.querySelectorAll<HTMLElement>('h1,h2,[role="alert"],[role="dialog"],dialog[open]'),
  )) {
    if (!shown(el)) continue;
    const reason = restriction(el.innerText?.trim() ?? '', true);
    if (reason) return { kind: 'stop', reason };
  }
  const history = expected === '/account/orders';
  const ignored =
    'script,style,template,noscript,svg,nav,form,input,textarea,address,del,s,strike,[contenteditable],[role="navigation"],[aria-label*="address" i],[aria-label*="otp" i],[autocomplete]';
  function rendered(el: Element) {
    // display:contents has no box of its own. Only use it when its contents
    // have visible layout and the surrounding box passes the normal checks.
    if (shown(el)) return true;
    if (
      getComputedStyle(el).display !== 'contents' ||
      el.closest('[hidden],[aria-hidden="true"]') ||
      !el.parentElement ||
      !shown(el.parentElement)
    )
      return false;
    const range = document.createRange();
    range.selectNodeContents(el);
    return Array.from(range.getClientRects()).some((rect) => rect.width && rect.height);
  }
  function scrollerFor(el: Element) {
    for (let panel = el.parentElement; panel; panel = panel.parentElement) {
      if (
        panel.scrollHeight > panel.clientHeight + 2 &&
        /auto|scroll/.test(getComputedStyle(panel).overflowY)
      )
        return panel;
    }
    return document.scrollingElement;
  }
  const tokens: { el: Element; value: string }[] = [];
  const pagerLabels = new Set<HTMLElement>();
  const compact = (text: string) => text.normalize('NFKC').replace(/[\s\p{Cf}\ufe0f]/gu, '');
  const walker = document.createTreeWalker(root, NodeFilter.SHOW_TEXT);
  const crossedOut = new WeakMap<Element, boolean>();
  function struck(el: Element): boolean {
    const known = crossedOut.get(el);
    if (known !== undefined) return known;
    const result =
      getComputedStyle(el).textDecorationLine.includes('line-through') ||
      (el !== root && !!el.parentElement && struck(el.parentElement));
    crossedOut.set(el, result);
    return result;
  }
  let node: Node | null;
  let loginLabel = false;
  while ((node = walker.nextNode())) {
    const el = node.parentElement;
    // A pagination label can live in a navigation footer or be split across
    // spans. Keep it separate from the text used for order fields.
    if (
      mode === 'more' &&
      el &&
      node.nodeValue &&
      node.nodeValue.length < 100 &&
      /load|show|view|see/i.test(compact(node.nodeValue)) &&
      !el.closest('script,style,template,noscript,svg')
    )
      pagerLabels.add(el);
    if (!el || el.closest(ignored) || !rendered(el) || struck(el)) continue;
    const value = node.textContent
      ?.replace(/[\u200b-\u200f\u202a-\u202e\u2066-\u2069\ufeff]/g, '')
      .trim()
      .replace(/\s+/g, ' ');
    if (!value || value.length > 250) continue;
    // Some card headers are buttons. Keep their visible placement and bill
    // fields, but never read action labels as products or activate those buttons.
    const button = el.closest('button');
    if (
      !history &&
      button &&
      !/^(?:(?:order\s+)?(?:placed|delivered|cancelled)|total bill|bill summary|order details)\b/i.test(
        button.innerText.trim(),
      )
    )
      continue;
    const reason = restriction(value, false);
    if (reason) return { kind: 'stop', reason };
    if (/^(?:sign in|log ?in)$/i.test(value)) loginLabel = true;
    tokens.push({ el, value });
    if (tokens.length > 6000) return { kind: 'unreadable', missing: 'layout' };
  }
  // Parse only a labelled placement instant. Never substitute delivery, membership or refund dates.
  function placement(text: string) {
    const label =
      /^(?:(?:order\s+)?placed(?:\s+(?:on|at))?|ordered(?:\s+(?:on|at))?|order (?:date(?: (?:and|&) time)?|time)|date of order)\b\s*[:–-]?\s*/i;
    const normalized = text.normalize('NFKC').replace(/\s+/g, ' ').trim();
    if (!label.test(normalized)) return;
    let value = normalized
      .replace(label, '')
      .replace(
        /\b(?:mon|tue(?:s)?|wed(?:nes)?|thu(?:rs)?|fri|sat(?:ur)?|sun)(?:day)?\b[,.]?/gi,
        ' ',
      )
      .replace(/(\d)\s*(?:st|nd|rd|th)\b/gi, '$1')
      .replace(/\bIST$/i, '')
      .replace(/[|•·,@]/g, ' ')
      .replace(/\b(?:at|on)\b/gi, ' ')
      .replace(/\s+/g, ' ')
      .trim();
    const iso = /^(\d{4}-\d\d-\d\d)(?:[T ](\d\d:\d\d)(?::(\d\d))?(Z|[+-]\d\d:\d\d)?)?$/.exec(value);
    if (iso)
      return iso[1] + (iso[2] ? 'T' + iso[2] + ':' + (iso[3] ?? '00') + (iso[4] ?? '+05:30') : '');
    const time = /\b(\d{1,2})\s*:\s*(\d\d)(?::(\d\d))?\s*([ap]\.?\s*m\.?)?(?=\s|$)/i.exec(value);
    const pad = (n: number) => String(n).padStart(2, '0');
    let suffix = '';
    if (time) {
      let hour = Number(time[1]);
      if (hour > 23 || Number(time[2]) > 59 || Number(time[3] ?? 0) > 59) return;
      if (time[4]) {
        if (hour < 1 || hour > 12) return;
        hour = (hour % 12) + (/^p/i.test(time[4]) ? 12 : 0);
      }
      suffix = 'T' + pad(hour) + ':' + time[2] + ':' + (time[3] ?? '00') + '+05:30';
      value = value.replace(time[0], '').trim();
    }
    value = value.replace(/^([a-z]{3,9})\.? (\d{1,2}) (\d{4})$/i, '$2 $1 $3');
    const date = /^(\d{1,2})[ ./-]([a-z]{3,9}|\d{1,2})\.?[ ./-]+(\d{4})$/i.exec(value);
    if (!date) return;
    const month =
      Number(date[2]) ||
      ['jan', 'feb', 'mar', 'apr', 'may', 'jun', 'jul', 'aug', 'sep', 'oct', 'nov', 'dec'].indexOf(
        date[2]!.slice(0, 3).toLowerCase(),
      ) + 1;
    const day = Number(date[1]);
    if (
      month < 1 ||
      month > 12 ||
      day < 1 ||
      day > new Date(Date.UTC(Number(date[3]), month, 0)).getUTCDate()
    )
      return;
    return date[3] + '-' + pad(month) + '-' + pad(day) + suffix;
  }
  // Some layouts put the status, placement and following field in a
  // single text node. Keep the match bounded to a labelled calendar date.
  const stamp =
    /\b(?:order\s+)?placed\s+(?:at|on)\s*[:–-]?\s*\d{1,2}(?:\s*(?:st|nd|rd|th))?\s+[a-z]{3,9}\.?\s+\d{4}\b(?:[,\s]+(?:at\s+)?\d{1,2}\s*:\s*\d\d(?::\d\d)?(?:\s*[ap]\.?\s*m\.?)?)?/i;
  const placements: { el: Element; date: string }[] = [];
  for (let i = 0; i < tokens.length; i++) {
    const first = tokens[i]!;
    if (!/^(?:order(?:ed)?|placed|date)\b|\bplaced\s+(?:at|on)\b/i.test(first.value)) continue;
    const parts = tokens.slice(i, i + 16).map((t) => t.value.normalize('NFKC'));
    const match = stamp.exec(parts.join(' '));
    for (let n = parts.length; n > 0; n--) {
      const text = parts.slice(0, n).join(' ');
      let date = placement(text);
      // Require the label to start in this token and the value to end
      // in the last one. A later card cannot supply a missing date.
      if (
        !date &&
        match &&
        match.index < parts[0]!.length &&
        match.index + match[0].length > text.length - parts[n - 1]!.length &&
        match.index + match[0].length <= text.length
      )
        date = placement(match[0]);
      if (!date) continue;
      placements.push({ el: first.el, date });
      i += n - 1;
      break;
    }
  }
  if (history) {
    const historyUrl = location.origin + '/account/orders';
    const links = new Map<Element, string>();
    const entries = new Map<string, HistoryEntry>();
    for (const link of Array.from(root.querySelectorAll<HTMLAnchorElement>('a[href]'))) {
      if (
        !['https://www.zepto.com', 'https://zepto.com'].includes(link.origin) ||
        link.username ||
        link.password ||
        !/^\/order\/[\w-]{1,120}\/?$/.test(link.pathname) ||
        !rendered(link)
      )
        continue;
      const path = link.pathname.replace(/\/$/, '');
      const archived = new URLSearchParams(link.search).get('isArchived');
      const url =
        link.origin +
        path +
        (archived === 'true' || archived === 'false' ? '?isArchived=' + archived : '');
      links.set(link, path);
      if (!entries.has(path) || archived === 'true' || archived === 'false')
        entries.set(path, { url });
    }

    // The anchor may be a sibling of the date/price block or cover the whole
    // card. Finish searching the single-card ancestors before offering a click.
    const cards: { entry: HistoryEntry; target: HTMLElement }[] = [];
    const conflicts = new Set<string>();
    let unmatched = 0;
    const labels = tokens.filter((t) =>
      /\b(?:placed|ordered|order date|date of order)\b/i.test(t.value),
    );
    for (const { el, date } of placements) {
      let target: HTMLElement | undefined;
      let path: string | undefined;
      let total: string | undefined;
      let status: HistoryEntry['status'];
      let refundCompleted: true | undefined;
      let blocked = false;
      let container: Element | null = el;
      for (
        let depth = 0;
        container && container !== root && depth < 16;
        depth++, container = container.parentElement
      ) {
        const box: Element = container;
        if (
          labels.filter((p) => box.contains(p.el)).length > 1 ||
          placements.filter((p) => box.contains(p.el)).length > 1
        )
          break;
        if (!target && box instanceof HTMLElement && placement(box.innerText) === date)
          target = box;
        const paths = new Set(
          Array.from(links)
            .filter(([link]) => box.contains(link) || link.contains(box))
            .map(([, key]) => key),
        );
        if (paths.size > 1) {
          blocked = true;
          break;
        }
        path ??= paths.values().next().value;
        const fields = tokens
          .filter((t) => box.contains(t.el))
          .map((t) => t.value)
          .join(' ');
        const amounts =
          fields
            .replace(/(\d)\s*\.\s*(\d{1,2})\b/g, '$1.$2')
            .match(/(?:₹|INR)\s*[\d,]+(?:\.\d{1,2})?/g) ?? [];
        if (amounts.length === 1 && !total) total = amounts[0];
        if (/\brefund\s+completed\b/i.test(fields)) refundCompleted = true;
        const delivered = /(?:^|\border )delivered\b/i.test(fields);
        const cancelled = /(?:^|\border )cancelled\b/i.test(fields);
        if (
          delivered !== cancelled &&
          !/\b(?:partial(?:ly)?|refunded|returned|replaced|undelivered|not delivered|out of stock)\b/i.test(
            fields,
          )
        )
          status = delivered ? 'DELIVERED' : 'CANCELLED';
        else if (delivered || cancelled) status = undefined;
        // A refund badge can follow the header and the thumbnails. Keep
        // reading inside this card until the next placement boundary.
      }
      if (path) {
        const entry = entries.get(path);
        if (!entry) continue;
        if (
          entry.date &&
          entry.date !== date &&
          entry.date.slice(0, 10) !== date &&
          date.slice(0, 10) !== entry.date
        ) {
          conflicts.add(path);
          entries.delete(path);
          continue;
        }
        if (!entry.date || date.length > entry.date.length) entry.date = date;
        if (total) entry.total = total;
        if (status) entry.status = status;
        if (refundCompleted) entry.refundCompleted = true;
      } else if (
        !blocked &&
        target &&
        total &&
        status &&
        date.includes('T') &&
        !target.closest('form,button,a,[role="button"],[role="menuitem"]') &&
        !target.querySelector('button,a,input,[role="button"]')
      )
        cards.push({ entry: { url: historyUrl, date, total, status, refundCompleted }, target });
      else unmatched++;
    }
    if (!entries.size && !cards.length && loginLabel) return { kind: 'stop', reason: 'sign-in' };
    const matches = (entry: HistoryEntry) =>
      cards.filter((card) => card.entry.date === entry.date && card.entry.total === entry.total);
    const hasLink = (entry: HistoryEntry) =>
      Array.from(entries.values()).some(
        (item) => entry.date === item.date && entry.total === item.total,
      );
    if (source) {
      const found = matches(source);
      if (source.url !== historyUrl || found.length !== 1 || hasLink(source))
        return { kind: 'unreadable', missing: 'card' };
      const target = found[0]!.target;
      if (mode === 'locate') {
        target.scrollIntoView({ block: 'center', behavior: 'instant' });
        return { kind: 'opening', target };
      }
      target.click();
      return { kind: 'opening' };
    }
    const unique = cards.filter((c) => matches(c.entry).length === 1 && !hasLink(c.entry));
    const entriesFound = [...entries.values(), ...unique.map((c) => c.entry)];
    let advanced = false;
    let pager: PagerIssue | undefined;
    const tail = placements.at(-1)?.el ?? Array.from(links.keys()).at(-1);
    const panel = tail && scrollerFor(tail);
    const end =
      !!panel &&
      tokens.some(
        (t) =>
          /^(?:no more orders|end of (?:your )?orders|you(?:'|’)ve reached the end of (?:your )?orders)[.!]?$/i.test(
            t.value,
          ) && panel.contains(t.el),
      );
    if (tail && panel && entriesFound.length) {
      if (mode === 'wheel') {
        // Bring the list into the outer viewport too. Infinite-scroll observers
        // can miss the last card when only the inner panel has moved.
        tail.scrollIntoView({ block: 'center', inline: 'nearest', behavior: 'instant' });
        return { kind: 'wheel', target: tail };
      }
      if (mode === 'advance' || mode === 'rewind') {
        const before = panel.scrollTop;
        panel.scrollTo({
          top: mode === 'rewind' ? 0 : before + Math.max(1, Math.floor(panel.clientHeight * 0.85)),
          behavior: 'instant',
        });
        advanced = Math.abs(panel.scrollTop - before) >= 1;
      }
      if (
        mode === 'more' &&
        !end &&
        (expectedCount === undefined || expectedCount === entriesFound.length)
      ) {
        pager = 'missing';
        // The last two cards can be in a different batch wrapper from the
        // first. Require the control to sit outside the individual card.
        const previous = placements.length
          ? placements.at(-2)?.el
          : Array.from(links.keys()).at(-2);
        const buttons = new Set<HTMLElement>();
        const label = (el: HTMLElement) =>
          compact(el.innerText).replace(
            /^(?:[↓⬇⇩⤓⌄∨]+|arrow_downward|keyboard_arrow_down|expand_more)|[↓⬇⇩⤓⌄∨]+$/gi,
            '',
          );
        const matchesPager = (text: string) =>
          /^(?:loadmore|(?:load|show|view|see)(?:more|older|previous)orders)$/i.test(text);
        for (const el of pagerLabels) {
          let b: HTMLElement | null = el.closest<HTMLElement>('button,[role="button"],a') ?? el;
          // Use the whole clickable control when the label ignores pointer
          // events or "Load" and "More" have separate layout boxes.
          for (let depth = 0; b && b !== root && depth < 6; depth++) {
            const text = label(b);
            if (matchesPager(text) && shown(b) && getComputedStyle(b).pointerEvents !== 'none')
              break;
            if (b.matches('button,[role="button"],a') || text.length > 40) {
              b = null;
              break;
            }
            b = b.parentElement;
          }
          if (!b || b === root || !matchesPager(label(b)) || !shown(b)) continue;
          if (
            b.closest(
              'form,a[href]:not([href="#"]),a[download],a[target],dialog,[role="dialog"],[role="menu"],aside,header,[contenteditable]',
            ) ||
            b.querySelector('button,a,input,[role="button"],select,textarea')
          )
            continue;
          let region: Element | null = tail.parentElement;
          while (region && !region.contains(b)) region = region.parentElement;
          if (!region || region === root || (previous && !region.contains(previous))) continue;
          if (!previous && /^loadmore$/i.test(label(b))) continue;
          if (
            !panel.contains(b) &&
            region !== panel.parentElement &&
            region !== panel.parentElement?.parentElement
          )
            continue;
          const box = b.getBoundingClientRect();
          const column = panel.getBoundingClientRect();
          const center = box.left + box.width / 2;
          if (
            center < column.left ||
            center > column.right ||
            box.top < tail.getBoundingClientRect().bottom - 1
          )
            continue;
          buttons.add(b);
        }
        const more = buttons.values().next().value;
        if (buttons.size > 1) pager = 'ambiguous';
        if (buttons.size === 1 && more) {
          more.scrollIntoView({ block: 'center', inline: 'nearest', behavior: 'instant' });
          const box = more.getBoundingClientRect();
          const hit = document.elementFromPoint(box.left + box.width / 2, box.top + box.height / 2);
          if (
            more.closest(':disabled,[disabled],[inert],[aria-disabled="true"],[aria-busy="true"]')
          )
            pager = 'disabled';
          else if (!more.contains(hit)) pager = 'covered';
          else return { kind: 'pager', target: more };
        }
      }
    }
    return {
      kind: 'history',
      entries: entriesFound.slice(0, mode ? 301 : 31),
      ambiguous:
        unmatched +
        cards.filter((c) => matches(c.entry).length > 1 && !hasLink(c.entry)).length +
        conflicts.size,
      advanced,
      end,
      pager,
    };
  }
  const key = /^\/order\/([\w-]{1,120})$/.exec(expected)?.[1];
  if (
    !key ||
    (source &&
      !['/account/orders', expected].includes(new URL(source.url).pathname.replace(/\/$/, '')))
  )
    return { kind: 'stop', reason: 'navigation' };
  if (!tokens.length) return { kind: 'loading' };
  // A field may be split across sibling text nodes. Do not return unlabelled text.
  function field(pattern: RegExp, skipAfter?: RegExp) {
    const found = new Set<string>();
    for (let i = 0; i < tokens.length; i++) {
      if (i && skipAfter?.test(tokens[i - 1]!.value)) continue;
      for (let n = Math.min(tokens.length - i, 6); n > 0; n--) {
        const label = tokens
          .slice(i, i + n)
          .map((t) => t.value)
          .join(' ');
        const match = pattern.exec(
          /₹|INR/i.test(label) ? label.replace(/(\d)\s*\.\s*(\d{1,2})$/, '$1.$2') : label,
        );
        if (match?.[1]) {
          found.add(match[1]);
          break;
        }
      }
    }
    return found.size === 1 ? Array.from(found)[0] : undefined;
  }
  const dates = new Set(placements.map((p) => p.date));
  const total =
    field(
      /^(?:grand total|order total|total amount|bill total|total bill)\s*[:–-]?\s*((?:₹|INR)\s*[\d,]+(?:\.\d{1,2})?)$/i,
    ) ?? field(/^total\s*[:–-]?\s*((?:₹|INR)\s*[\d,]+(?:\.\d{1,2})?)$/i, /\b(?:item|sub|line)$/i);
  const hasDetailDate = dates.size > 0;
  const detailsReady = hasDetailDate && !!total;
  if (mode === 'detail' && !detailsReady) {
    // The last item can already be visible while the lazy bill and date
    // below it are still outside the right-hand scrolling panel.
    const tail = tokens.findLast((t) =>
      /^(?:bill summary|order details|total bill|item total|order placed at)$|\bunits?$/i.test(
        t.value,
      ),
    );
    if (tail) {
      const panel = scrollerFor(tail.el);
      if (panel) panel.scrollTop = panel.scrollHeight;
    }
  }
  if (source?.date) dates.add(source.date);
  const date = Array.from(dates).sort((a, b) => b.length - a.length)[0];
  if (!date && loginLabel) return { kind: 'stop', reason: 'sign-in' };
  if (!date) return { kind: 'unreadable', missing: 'date' };
  if (
    Array.from(dates).some(
      (d) => d !== date && d !== date.slice(0, 10) && Date.parse(d) !== Date.parse(date),
    )
  )
    return { kind: 'unreadable', missing: 'conflict' };
  const number = field(/^order\s*(?:id|number|no\.?|#)\s*[:#-]?\s*((?=[\w.-]*\d)[\w.-]{3,120})$/i);
  const discount = field(/^(?:total )?discount\s*[:–-]?\s*((?:₹|INR)\s*[\d,]+(?:\.\d{1,2})?)$/i);
  const itemTotal = field(/^item total\s*[:–-]?\s*((?:₹|INR)\s*[\d,]+(?:\.\d{1,2})?)$/i);
  const redeemed = field(/^z[\s-]*coins\s*:?\s*[-−]\s*((?:₹|INR)\s*[\d,]+(?:\.\d{1,2})?)$/i);
  const fee = field(/^delivery fee\s*:?\s*(free|(?:₹|INR)\s*[\d,]+(?:\.\d{1,2})?)$/i);
  const deliveryFee = fee?.toLowerCase() === 'free' ? '0' : fee;
  const has = (pattern: RegExp) => tokens.some((t) => pattern.test(t.value));
  const tally = field(
    /^(?:\d+\s+items?\s+in\s+order\s+)?(\d{1,4}\s+out\s+of\s+\d{1,4})\s+(?:items?\s+)?delivered$/i,
  )
    ?.split(/\s+out\s+of\s+/i)
    .map(Number);
  const refundCompleted =
    source?.refundCompleted ||
    !!field(/^(refund\s+completed)(?:\s*[:–-]?\s*(?:₹|INR)\s*[\d,]+(?:\.\d{1,2})?)?$/i);
  const refundAmount = refundCompleted
    ? field(/^(?:refund amount|amount refunded)\s*[:–-]?\s*((?:₹|INR)\s*[\d,]+(?:\.\d{1,2})?)$/i)
    : undefined;
  const uncertain = has(
    /\b(?:returned|unavailable|replaced|undelivered|not delivered|delivery failed|out for delivery)\b/i,
  );
  const detailDelivered = has(
    /^(?:order )?(?:status\s*[:–-]?\s*)?delivered(?: in \d+ (?:min|minute)s?| priority with club)?$/i,
  );
  const detailCancelled = has(/^(?:order )?(?:status\s*[:–-]?\s*)?cancelled$/i);
  const delivered = detailDelivered || source?.status === 'DELIVERED';
  const cancelled = detailCancelled || source?.status === 'CANCELLED';
  const items: Line[] = [];
  const product = (s: string) =>
    s.length <= 250 &&
    /\p{L}/u.test(s) &&
    !/[@₹]|:\/\/|\d(?:[ -]*\d){6,}|\b(?:otp|pin|card|upi|account|address|delivery|payment|phone|email|order|invoice|total|cash|discount|saved|tax|password|token|cookie|refund|amount|mrp|qty|quantity|handling|fee|charge|login|mobile|contact)\b/iu.test(
      s,
    );
  const price = /^(?:₹|INR)?\s*[\d,]+(?:\.\d{1,2})?$/;
  // Out-of-stock rows can have a stock label in place of the unit count.
  // A missing unit count never means one pack.
  // The displayed row amount already covers all units. A crossed-out MRP is not a sale price.
  const declared = Number(
    field(
      /^(\d{1,4})\s*items?\s+in\s+(?:(?:this|the|your)\s+)?order(?:\s+\d+\s+out\s+of\s+\d+\s+delivered)?$/i,
    ) ?? field(/^(\d{1,4})\s*items?$/i),
  );
  let unmatchedRows = false;
  if (declared || tally || has(/^(?:\d+\s*)?units?$/i)) {
    const groups = new Set<Element>();
    const measure =
      /(?:^|\s)((?:\d+\s*[x×]\s*)?\d+(?:\.\d+)?\s*(?:kg|g|gms?|grams?|ml|ltrs?|l|litres?|pcs?|pieces?|dozen|units?|packs?|bottles?|cans?|sets?|pairs?|boxes|box|bunch(?:es)?)(?:\s*\([^()]{1,45}\))?)$/i;
    for (const token of tokens) {
      if (!/(?:units?|stock)\b/i.test(token.value)) continue;
      let container: Element | null = token.el;
      for (
        let depth = 0;
        container && container !== root && depth < 9;
        depth++, container = container.parentElement
      ) {
        const box: Element = container;
        if (groups.has(box) || Array.from(groups).some((group) => box.contains(group))) break;
        const fields = tokens.filter((t) => box.contains(t.el)).map((t) => t.value);
        if (fields.length > 20) break;
        const row = fields
          .join(' ')
          .replace(/\s+/g, ' ')
          .replace(/(units?)\s*[•·∙]\s*(?=out\s+of\s+stock)/i, '$1 ')
          .replace(/(\d)\s*\.\s*(\d{1,2})$/, '$1.$2');
        const line =
          /^(.+?)(?:\s*[•·∙]\s*|\s+)(?:([1-9]\d{0,3})\s*units?\s*)?(out\s+of\s+stock\s*)?((?:₹|INR)\s*[\d,]+(?:\.\d{1,2})?|free)$/i.exec(
            row,
          );
        if (!line || (!line[2] && !line[3])) continue;
        const before = line[1]!.trim();
        // Keep a separately rendered size together, including multipacks
        // and alternative weights. Do not attach the first size to the name.
        const first = fields[0]!;
        const size = before.startsWith(first + ' ') ? before.slice(first.length).trim() : '';
        const pack =
          size &&
          size.split(/\s*(?:\+|\bor\b|\/)\s*/i).every((part) => measure.exec(part)?.[1] === part)
            ? size
            : measure.exec(before)?.[1];
        const name = pack ? before.slice(0, -pack.length).trim() : before;
        // Without a pack, require a single, separately labelled product.
        // Never promote a size-only fragment to a product name.
        if (!pack && (fields[0] !== name || /^\d+(?:\.\d+)?\s*[a-z]{1,6}$/i.test(name))) continue;
        if (!product(name) || (pack && (pack.length > 60 || !product(pack)))) continue;
        const amount = line[4]!.toLowerCase() === 'free' ? '0' : line[4]!;
        items.push({
          name,
          pack,
          quantity: line[2] ? Number(line[2]) : undefined,
          outOfStock: line[3] ? true : undefined,
          amount,
        });
        groups.add(box);
        break;
      }
    }
    // A multi-unit product can make the pack sum look complete even
    // when a separate product or out-of-stock row was unreadable.
    unmatchedRows =
      items.length > 0 &&
      tokens.some(
        ({ el, value }) =>
          /^(?:\d+\s*units?|out\s+of\s+stock)$/i.test(value) &&
          !Array.from(groups).some((group) => group.contains(el)),
      );
  }
  // Accept explicit quantity and line-amount columns, never a unit-price column.
  if (!items.length)
    for (const table of Array.from(root.querySelectorAll('table,[role="table"]')).filter(shown)) {
      if (table.closest(ignored)) continue;
      const rows = Array.from(table.querySelectorAll('tr,[role="row"]'))
        .filter(shown)
        .map((row) =>
          Array.from(row.querySelectorAll<HTMLElement>('th,td,[role="cell"],[role="columnheader"]'))
            .filter(shown)
            .map((c) => c.innerText.trim().replace(/\s+/g, ' ')),
        );
      const headings = rows.shift() ?? [];
      const nameIndex = headings.findIndex((v) =>
        /^(?:product|item|description)(?: name)?$/i.test(v),
      );
      const qtyIndex = headings.findIndex((v) => /^(?:qty|quantity)$/i.test(v));
      const amountIndex = headings.findIndex((v) => /^(?:line total|amount|total)$/i.test(v));
      if (Math.min(nameIndex, qtyIndex, amountIndex) < 0) continue;
      for (const cells of rows) {
        const name = cells[nameIndex] ?? '',
          q = cells[qtyIndex] ?? '',
          amount = cells[amountIndex] ?? '';
        if (product(name) && /^[1-9]\d{0,3}$/.test(q) && price.test(amount))
          items.push({ name, quantity: Number(q), amount });
      }
    }
  if (!items.length) {
    // Bound an item card to the smallest ancestor containing one quantity, one
    // safe product label and one price. Multi-pack lines require an explicit total.
    const pack =
      /^(?:\d+\s*[x×]\s*)?\d+(?:\.\d+)?\s*(?:kg|g|gm|ml|ltr|l|pc|pcs|pieces?|dozen|units?|packs?)$/i;
    const quantity = (s: string) =>
      /^(?:(?:qty|quantity)\s*[:–-]?\s*|[x×]\s*)([1-9]\d{0,3})$/i.exec(s)?.[1] ??
      /^([1-9]\d{0,3})\s*[x×]$/i.exec(s)?.[1];
    // A currency symbol or Qty label can be in a span beside its value.
    const parts: typeof tokens = [];
    for (const token of tokens) {
      const last = parts.at(-1);
      if (
        last &&
        /^(?:₹|INR|qty|quantity|[x×])\s*[:–-]?$/i.test(last.value) &&
        /^[\d,]+(?:\.\d{1,2})?$/.test(token.value) &&
        last.el.parentElement?.contains(token.el)
      ) {
        last.el = last.el.parentElement;
        last.value += ' ' + token.value;
      } else parts.push({ ...token });
    }
    const groups = new Set<Element>();
    for (const token of parts) {
      const q = quantity(token.value);
      if (!q) continue;
      let el: Element | null = token.el;
      for (let depth = 0; el && el !== root && depth < 7; depth++, el = el.parentElement) {
        if (groups.has(el) || el.childElementCount > 15) break;
        const container: Element = el;
        const fields = parts.filter((t) => container.contains(t.el)).map((t) => t.value);
        if (fields.length > 12 || fields.filter(quantity).length !== 1) break;
        const labels = fields.filter((s) => !pack.test(s) && !quantity(s) && product(s));
        const packs = fields.filter((s) => pack.test(s));
        const amounts = fields
          .map(
            (s) =>
              /^(?:(?:line total|amount|total)\s*[:–-]?\s*)?((?:₹|INR)\s*[\d,]+(?:\.\d{1,2})?)$/i.exec(
                s,
              )?.[1],
          )
          .filter(Boolean);
        if (
          labels.length !== 1 ||
          packs.length > 1 ||
          amounts.length !== 1 ||
          (q !== '1' && !fields.some((s) => /^(?:line total|amount|total)\b/i.test(s)))
        )
          continue;
        items.push({ name: labels[0]!, pack: packs[0], quantity: Number(q), amount: amounts[0]! });
        groups.add(el);
        break;
      }
    }
  }
  const excluded = items.filter((item) => item.outOfStock).length;
  const partial =
    delivered &&
    !cancelled &&
    !uncertain &&
    excluded > 0 &&
    excluded < items.length &&
    tally?.[0] === items.length - excluded &&
    tally[1] === items.length &&
    (!declared || declared === items.length);
  const mixed =
    excluded > 0 ||
    (tally && tally[0] !== tally[1]) ||
    has(/\b(?:partially|partial|refunded|out of stock)\b/i);
  const status =
    delivered === cancelled
      ? 'UNKNOWN'
      : cancelled
        ? 'CANCELLED'
        : partial
          ? 'PARTIAL'
          : mixed || uncertain
            ? 'UNKNOWN'
            : 'DELIVERED';
  const incomplete =
    unmatchedRows ||
    (!!declared &&
      declared !== items.length &&
      (excluded > 0 || declared !== items.reduce((n, line) => n + (line.quantity ?? 0), 0))) ||
    (!!tally && tally[1] !== items.length);
  // A stable, identified order with a clear total can still be reviewed
  // if its item list cannot be read. Never treat a subset as a full basket.
  // Some cancellation pages repeat the status and bill but omit the date.
  const repeatsCard =
    !!total &&
    total.replace(/\s/g, '') === source?.total?.replace(/\s/g, '') &&
    (detailDelivered || detailCancelled);
  const summaryOnly =
    (!items.length || incomplete) &&
    !!number &&
    !!(total ?? source?.total) &&
    (status === 'CANCELLED' || status === 'DELIVERED') &&
    (detailsReady ||
      (source?.status === status &&
        !!source.date &&
        (hasDetailDate ||
          repeatsCard ||
          new URL(source.url).pathname.replace(/\/$/, '') === expected)));
  if ((!items.length && !summaryOnly) || items.length > 500)
    return {
      kind: 'unreadable',
      missing: 'lines',
      lineIssue: !declared ? 'heading' : !has(/units?\b/i) ? 'units' : 'price',
    };
  return {
    kind: 'order',
    incomplete: !summaryOnly && incomplete,
    detailsReady,
    order: {
      key,
      number,
      date,
      status,
      deliveredCount: partial ? tally[0] : undefined,
      items: summaryOnly ? [] : items,
      summaryOnly: summaryOnly ? true : undefined,
      refundCompleted: refundCompleted ? true : undefined,
      refundAmount,
      total: total ?? source?.total,
      discount,
      itemTotal,
      redeemed,
      deliveryFee,
    },
  };
}

// Only WebDriver calls this in the dedicated sign-in window. Never inspect input
// values or return page text, account details, query strings or browser state.
export function zeptoScreen(openLogin: boolean) {
  if (!['https://www.zepto.com', 'https://zepto.com'].includes(location.origin) || window !== top)
    return 'outside';
  if (!document.body || document.readyState === 'loading') return 'loading';
  const shown = (el: Element) =>
    el.getClientRects().length > 0 &&
    el.checkVisibility({ checkOpacity: true, checkVisibilityCSS: true }) &&
    !el.closest('[hidden],[aria-hidden="true"]');
  const visible = (selector: string) =>
    Array.from(document.querySelectorAll<HTMLElement>(selector)).filter(shown);
  if (visible('iframe[title*="captcha" i]').length) return 'verification';
  for (const heading of visible('h1,h2,[role="alert"],[role="dialog"],dialog[open]')) {
    const text = heading.innerText.trim();
    if (/^(?:too many requests|rate limit|(?:error )?429)\b/i.test(text)) return 'limited';
    if (/^(?:access denied|request blocked|forbidden|(?:error )?403)\b/i.test(text))
      return 'denied';
    if (/^(?:captcha|security check|verify you are|are you (?:a )?human)\b/i.test(text))
      return 'verification';
  }
  if (
    visible('input[type="tel"],input[type="password"],input[autocomplete="one-time-code"]').length
  )
    return 'login';
  const path = location.pathname.replace(/\/$/, '');
  if (/^\/order\/[\w-]{1,120}$/.test(path)) return path;
  const controls = visible('button,[role="button"],a,header span,header p');
  const login = controls.find(
    (el) =>
      /^(?:log ?in|sign in)$/i.test(el.innerText.trim()) &&
      !el.closest('form,dialog,[role="dialog"]'),
  );
  if (login) {
    if (openLogin) {
      login.click();
      return 'opened';
    }
    return 'login';
  }
  if (path === '/account/orders') return path;
  if (controls.some((el) => /^(?:profile|orders|my orders|log out)$/i.test(el.innerText.trim())))
    return 'signed-in';
  return 'waiting';
}
