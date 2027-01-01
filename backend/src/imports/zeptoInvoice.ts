import { z } from 'zod';
import { parseINR, sumPaise } from '@trackmyexpense/shared';
import { LocalError } from '../api/common.js';

const fragment = z.strictObject({
  left: z.number(),
  right: z.number(),
  y: z.number(),
  text: z.string().max(2000),
});
const layoutSchema = z.array(z.array(fragment).max(2000)).min(1).max(30);
type Fragment = z.infer<typeof fragment>;
const middle = (f: Fragment) => (f.left + f.right) / 2;
const invalid = () =>
  new LocalError(
    'Could not reconcile the Zepto invoice table. Check the individual order in Chrome.',
  );
function one<T>(values: T[]): T {
  if (values.length !== 1) throw invalid();
  return values[0]!;
}

export function isZeptoInvoice(text: string) {
  return (
    /\bzepto\b/i.test(text) &&
    /TAX INVOICE\s*\/\s*BILL OF SUPPLY/i.test(text) &&
    /Order No\./i.test(text)
  );
}

function lines(page: Fragment[], start: number) {
  const header = (s: string) => one(page.filter((f) => f.text === s));
  const serial = header('SR'),
    description = header('Description'),
    unit = header('Unit'),
    total = header('Total');
  const quantity = header('HSN Qty');
  const pitch = serial.y - description.y;
  if (
    pitch <= 0 ||
    !(
      middle(serial) < middle(description) &&
      middle(description) < middle(unit) &&
      middle(unit) < quantity.left &&
      quantity.right < total.left
    )
  )
    throw invalid();
  const footer = page.find((f) => f.text.startsWith('Item Total '))?.y ?? 0;
  const body = page.filter((f) => f.y < description.y - pitch && f.y > footer);
  const byHeight = (a: Fragment, b: Fragment) => b.y - a.y;
  const serials = body
    .filter((f) => Math.abs(middle(f) - middle(serial)) < pitch / 2 && /^\d{1,4}$/.test(f.text))
    .sort(byHeight);
  const names = body
    .filter(
      (f) => f.left >= description.left - pitch / 3 && f.right <= description.right + pitch / 3,
    )
    .sort(byHeight);
  // Names and pack descriptions wrap in a narrow column. Each line group is vertically
  // centred on the same serial, quantity and final total, even across page breaks.
  const groups: Fragment[][] = [];
  for (const f of names) {
    const last = groups.at(-1);
    if (!last || last.at(-1)!.y - f.y > pitch * 1.2) groups.push([f]);
    else last.push(f);
  }
  if (!serials.length || serials.length !== groups.length) throw invalid();
  return serials.map((s, i) => {
    const group = groups[i]!;
    if (
      Number(s.text) !== start + i ||
      Math.abs((group[0]!.y + group.at(-1)!.y) / 2 - s.y) > pitch / 3
    )
      throw invalid();
    const aligned = body.filter((f) => Math.abs(f.y - s.y) < pitch / 3);
    const detail = one(
      aligned.filter(
        (f) =>
          f.left > description.right && f.left < unit.right + pitch && f.right > quantity.right,
      ),
    );
    const amount = one(aligned.filter((f) => f.left > quantity.right && f.right >= middle(total)));
    // PDFKit groups Unit MRP, HSN, Qty and tax fields on the left. Cess may be
    // grouped with the last column. Only the final amount is the line total.
    const cells = detail.text.trim().split(/\s+/);
    const qty = cells[2] ?? '';
    const gross = amount.text.trim().split(/\s+/).at(-1)!;
    if (
      !/^\d+\.\d{2}$/.test(cells[0]!) ||
      !/^\d{4,8}$/.test(cells[1]!) ||
      !/^[1-9]\d{0,3}$/.test(qty) ||
      !/^\d[\d,]*\.\d{2}$/.test(gross)
    )
      throw invalid();
    const label = group
      .map((f) => f.text)
      .join(' ')
      .replace(/\s+/g, ' ')
      .trim();
    const pack =
      /\s((?:\d+\s*[x×]\s*)?\d+(?:\.\d+)?\s*(?:kg|g|gm|ml|l|ltr|pcs?|pieces?|packs?|units?|dozen)(?:\s*\([^()]{1,45}\))?)$/i.exec(
        label,
      );
    const name = pack ? label.slice(0, pack.index).trim() : label;
    if (!name || !/\p{L}/u.test(name) || name.length > 160 || /@|\d{7,}/.test(name))
      throw invalid();
    return { name, pack: pack?.[1], quantity: Number(qty), amount: gross, unitMrp: cells[0]! };
  });
}

export function readZeptoInvoice(raw: string) {
  const pages = layoutSchema.parse(JSON.parse(raw));
  const all = pages.flat();
  const field = (pattern: RegExp) => one(all.flatMap((f) => pattern.exec(f.text)?.[1] ?? []));
  const number = field(/^Order No\.?\s*:\s*#?([\w.-]{3,120})$/i);
  const date = field(/^Date\s*:\s*(\d{2}-\d{2}-\d{4})$/i);
  const subtotal = field(/^Item Total\s+([\d,]+\.\d{2})$/i);
  const invoiceValue = field(/^Invoice Value\s+([\d,]+\.\d{2})$/i);
  const rows: ReturnType<typeof lines> = [];
  for (const page of pages) rows.push(...lines(page, rows.length + 1));
  const itemTotal = parseINR(subtotal);
  const difference = sumPaise(rows.map((r) => parseINR(r.amount)))! - itemTotal;
  // Keep every paise printed on the document. Larger differences can mean a lost
  // column or row. Small differences are shown to the user in the preview.
  if (rows.length > 500 || difference > BigInt(rows.length) || difference < -BigInt(rows.length))
    throw invalid();
  return { number, date, rows, itemTotal, invoiceValue };
}
