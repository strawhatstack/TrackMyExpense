import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { Router } from 'express';
import { z } from 'zod';
import {
  formatINR,
  hasKnownOrderStatus,
  sumPaise,
  sections,
  ZONE,
  type Paise,
} from '@trackmyexpense/shared';
import {
  periodOrders,
  purchases,
  rank,
  unitMetrics,
  net,
  cancelled,
  pendingRefund,
  knownTotal,
} from '../services/analytics.js';
import { querySchema, id, LocalError } from './common.js';

const money = (n: Paise) => (n == null ? 'Unknown' : formatINR(n));
const escape = (s: unknown) =>
  String(s)
    .replaceAll('&', '&amp;')
    .replaceAll('<', '&lt;')
    .replaceAll('>', '&gt;')
    .replaceAll('"', '&quot;');
const logo = readFileSync(
  resolve(import.meta.dirname, '../../../frontend/public/logo.svg'),
  'utf8',
);
const font = (subset: string) =>
  readFileSync(
    resolve(
      import.meta.dirname,
      '../../../node_modules/@fontsource-variable/inter/files/inter-' +
        subset +
        '-wght-normal.woff2',
    ),
  ).toString('base64');
const css = `
@font-face{font-family:Inter;src:url(data:font/woff2;base64,${font('latin')}) format("woff2");font-weight:100 900}
@font-face{font-family:Inter;src:url(data:font/woff2;base64,${font('latin-ext')}) format("woff2");font-weight:100 900;unicode-range:U+20B9}
@page{size:A4;margin:0}*{box-sizing:border-box}body{margin:0;background:white;color:#101431;font:1.78vw/1.45 Inter,sans-serif}
.sheet{width:100vw;height:141vw;padding:6vw;break-after:page;position:relative}
.sheet:last-of-type{break-after:auto}
header,footer,.row,.cards{display:flex;align-items:center;justify-content:space-between;gap:1em}header{font-weight:800;font-size:1.28em;justify-content:flex-start;gap:.5em}
svg{width:2.25em;height:2.25em}h1{font-size:2em;letter-spacing:-.04em;margin:.5em 0 0}p,footer{color:#525971;margin:.3em 0 1em}
footer{position:absolute;bottom:3vw;left:6vw;right:6vw;border-top:1px solid #d5d7e9;padding-top:1em;font-size:.84em}
.cards>div{min-width:0;overflow-wrap:anywhere;flex:1;background:#eee7ff;padding:1em;border-radius:.75em}.cards>div:first-child{background:#daf9e7}
b{display:block;font-size:1.55em}h2{font-size:1.25em;margin:1em 0 .55em}table{border-collapse:collapse;width:100%;table-layout:fixed}
th,td{text-align:left;padding:.65em .6em;overflow-wrap:anywhere;border-bottom:1px solid #dee0ee;vertical-align:middle;font-size:.94em}
td:first-child,th:first-child{width:39%}th{background:#ede7ff}td:last-child,th:last-child{text-align:right}tr{break-inside:avoid}
.chart{display:flex;gap:1em;border-bottom:1px solid #ddd;align-items:end;margin:1em 0 2em;height:11em}.bar{overflow-wrap:anywhere;flex:1;text-align:center;min-width:0;font-size:.9em}
.bar div{margin:.25em auto;width:66%;border-radius:.5em .5em 0 0}.key{display:inline-block;width:.8em;height:.8em;margin-right:.5em;border-radius:50%}
@media print{body{font-size:10.4pt}.sheet{width:210mm;height:296mm;padding:13mm}footer{bottom:7mm;left:13mm;right:13mm}}
`;
const options = z.object({
  sections: z.array(z.enum(sections)).min(1).max(sections.length),
  categories: z.array(id).max(100).default([]),
});
type Block = {
  title: (typeof sections)[number];
  headers: string[];
  rows: string[][];
  colours?: string[];
};
const trim = (s: string) => (s.length > 46 ? s.slice(0, 45) + '…' : s);
async function render(input: unknown) {
  const q = querySchema.parse(input),
    opts = options.parse(input);
  const all = await periodOrders(q),
    filter = opts.categories.length > 0;
  const lines = purchases(all).filter((i) => !filter || opts.categories.includes(i.categoryId));
  const ids = new Set(lines.map((i) => i.orderId)),
    orders = filter ? all.filter((o) => ids.has(o.id)) : all;
  // Count only visible orders for review while preserving confirmed amounts in totals.
  const visible = orders.filter(hasKnownOrderStatus),
    merchandise = orders.filter((o) => !cancelled(o)),
    categories = rank(lines, 'category');
  const spent = knownTotal(
    filter ? lines.map((i) => i.amount) : merchandise.map((o) => o.deliveredMerchandisePaise),
  );
  const refunds = orders.flatMap((o) => o.refunds);
  const pending = refunds.filter((r) => pendingRefund(r.status));
  const blocks: Block[] = [
    {
      title: sections[0],
      headers: ['Measure', 'Scope', 'Value'],
      rows: [
        [
          'Recorded payments',
          'Including paid invoices',
          money(knownTotal(orders.map((o) => o.confirmedPaidPaise))),
        ],
        ['Confirmed cash outflow', 'Orders', money(sumPaise(orders.map(net)))],
        [
          'Distinct products',
          'Delivered lines',
          String(new Set(lines.map((l) => l.productId)).size),
        ],
        [
          'Pending refunds',
          'Expected',
          pending.length ? money(sumPaise(pending.map((r) => r.expectedPaise))) : 'None recorded',
        ],
        ['Needs review', 'Orders', String(visible.filter((o) => o.reviewReason != null).length)],
      ],
    },
    {
      title: sections[1],
      headers: ['Category', 'Share', 'Delivered'],
      rows: categories.map((r) => [r.name, r.share == null ? '—' : r.share + '%', money(r.amount)]),
      colours: categories.map((c) => c.colour),
    },
    {
      title: sections[2],
      headers: ['Product', 'Orders', 'Delivered'],
      rows: rank(lines, 'product')
        .slice(0, 25)
        .map((r) => [r.name, String(r.orders), money(r.amount)]),
    },
    {
      title: sections[3],
      headers: ['Family or item', 'Quantity', 'Average per unit'],
      rows: rank(lines, 'family').flatMap((r) => {
        const rows = lines.filter((i) => i.productId === r.id || 'family-' + i.familyId === r.id);
        const units = unitMetrics(rows);
        return [
          ...units.map((u) => [r.name, u.quantity, money(u.average) + ' / ' + u.unit]),
          ...(rows.some((i) => !i.micros) ? [[r.name, 'Unknown', '—']] : []),
        ];
      }),
    },
  ];
  const pages: string[] = [];
  let remaining = 0;
  const fmt = (date: string) =>
    new Date(date).toLocaleDateString('en-IN', {
      day: 'numeric',
      month: 'short',
      year: 'numeric',
      timeZone: ZONE,
    });
  const timestamp = new Date().toLocaleString('en-IN', {
    timeZone: ZONE,
    dateStyle: 'medium',
    timeStyle: 'short',
  });
  for (const block of blocks.filter((b) => opts.sections.includes(b.title))) {
    const overview = block.title === sections[0],
      chart = block.title === sections[1];
    let start = 0;
    do {
      let body = '';
      if (overview)
        body = `<div class="cards"><div>Delivered expenditure<b>${money(spent)}</b></div><div>Orders with deliveries<b>${new Set(lines.map((i) => i.orderId)).size}</b></div></div>`;
      if (chart && start === 0 && categories.length)
        body += `<div class="chart">${categories
          .slice(0, 5)
          .map(
            (r) =>
              `<div class="bar">${money(r.amount)}<div style="height:${(r.share ?? 0) * 0.075}em;background:${r.colour}"></div>${escape(r.name.slice(0, 14))}</div>`,
          )
          .join('')}</div>`;
      const rows = block.rows.slice(start, start + (chart && start === 0 ? 6 : 9));
      body += `<h2>${escape(block.title)}${start ? ' (continued)' : ''}</h2>`;
      body += rows.length
        ? `<table><thead><tr>${block.headers.map((h) => '<th>' + h + '</th>').join('')}</tr></thead><tbody>${rows.map((row, i) => '<tr>' + row.map((cell, j) => `<td>${!j && block.colours ? '<span class="key" style="background:' + block.colours[start + i] + '"></span>' : ''}${escape(trim(cell))}</td>`).join('') + '</tr>').join('')}</tbody></table>`
        : '<p>No matching records for this period.</p>';
      if (overview)
        body +=
          '<p>Spending and payments include known amounts only. Paid invoices use the reviewed invoice value. Net cash outflow requires refund evidence. Item totals can differ from invoice subtotals.</p>';
      // Budget vertical space for wrapping labels and repeat table headings per chunk.
      const weight = overview
        ? 30
        : (chart && !start && categories.length ? 14 : 0) +
          (rows.length ? 6 : 5) +
          rows.reduce((n, row) => n + (row.some((s) => s.length > 18) ? 5 : 3), 0);
      if (weight > remaining) {
        pages.push(body);
        remaining = 48 - weight;
      } else {
        pages[pages.length - 1] += body;
        remaining -= weight;
      }
      start += rows.length;
    } while (start < block.rows.length);
  }
  const heading = `<header>${logo}TrackMyExpense</header><h1>${q.from.slice(0, 7) === q.to.slice(0, 7) ? new Date(q.from).toLocaleString('en-IN', { month: 'long' }) + ' spending' : 'Spending'} report</h1><p>${fmt(q.from)} – ${fmt(q.to)} · ${escape(q.merchant ?? 'All merchants')}${filter ? ' · Selected categories, whole-order financials' : ''}</p>`;
  const sheets = pages.map(
    (body, i) =>
      `<section class="sheet">${heading}${body}<footer><span>Generated ${timestamp} IST · INR (₹)</span><span>Page ${i + 1} of ${pages.length}</span></footer></section>`,
  );
  const html = (body: string) =>
    `<!doctype html><html><head><meta charset="utf-8"><meta http-equiv="Content-Security-Policy" content="default-src 'none'; style-src 'unsafe-inline'; font-src data:"><style>${css}</style></head><body>${body}</body></html>`;
  return { q, html, sheets };
}
export const reports = Router();
reports.post('/reports/preview', async (req, res) => {
  const { q, html, sheets } = await render(req.body),
    page = Math.min(q.page, sheets.length);
  res.json({ page, pages: sheets.length, html: html(sheets[page - 1]!) });
});
let printing = false;
reports.post('/reports/pdf', async (req, res) => {
  if (printing) throw new LocalError('A PDF is already being created.', 409);
  printing = true;
  try {
    const { q, html, sheets } = await render(req.body);
    const { default: puppeteer } = await import('puppeteer-core');
    const browser = await puppeteer.launch({
      executablePath: '/Applications/Google Chrome.app/Contents/MacOS/Google Chrome',
      headless: true,
      args: ['--disable-background-networking', '--disable-sync', '--no-first-run'],
    });
    try {
      const tab = await browser.newPage();
      await tab.setOfflineMode(true);
      await tab.setContent(html(sheets.join('')), { waitUntil: 'load' });
      const pdf = await tab.pdf({
        format: 'A4',
        printBackground: true,
        preferCSSPageSize: true,
        waitForFonts: true,
        timeout: 90000,
      });
      res
        .attachment(`TrackMyExpense_${q.from}_${q.to}.pdf`)
        .type('application/pdf')
        .send(Buffer.from(pdf));
    } finally {
      await browser.close();
    }
  } finally {
    printing = false;
  }
});
