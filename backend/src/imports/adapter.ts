import { z } from 'zod';
import {
  orderImportSchema,
  parseINR,
  sumPaise,
  occurrenceKey,
  type OrderImport,
  type ParsedOrder,
} from '@trackmyexpense/shared';
import { LocalError } from '../api/common.js';
import { csvOrders, decode, nativeText, visibleText, type FileInput } from './reader.js';
import { isZeptoInvoice, readZeptoInvoice } from './zeptoInvoice.js';
import { digest } from '../services/classify.js';
import type { InvoiceOrder } from '../domain/invoice.js';

export interface MerchantAdapter {
  code: string;
  availability: { automatic: boolean; reason: string };
  discover(file: FileInput): Promise<{ orders: unknown[]; invoice?: boolean }>;
  extract(text: string): OrderImport;
  normaliseProduct(
    name: string,
    pack: string | undefined,
  ): NonNullable<OrderImport['items']>[number]['product'];
  shipments(order: ParsedOrder): ParsedOrder['shipments'];
  refunds(order: ParsedOrder): ParsedOrder['refunds'];
  discounts(order: ParsedOrder): ParsedOrder['adjustments'];
  validate(raw: unknown, kind?: FileInput['kind']): ParsedOrder;
  legacyInvoice?(order: InvoiceOrder): boolean;
}
const noLayout = () =>
  new LocalError('No reliable order ID, date and itemised table found. Try a structured export.');
function dateLabel(s: string) {
  const simple = /^(\d{4}-\d\d-\d\d)(?:[ T](\d\d:\d\d)(?::(\d\d))?(Z|[+-]\d\d:\d\d)?)?$/.exec(s);
  if (simple)
    return (
      simple[1] + 'T' + (simple[2] ?? '00:00') + ':' + (simple[3] ?? '00') + (simple[4] ?? '+05:30')
    );
  const parts =
    /^(\d{1,2})[ /-]([a-z]+|\d\d)[ ,/-]+(\d{4})(?:[ ,]+(?:at )?(\d{1,2}):(\d\d)\s*(am|pm)?)?$/i.exec(
      s,
    );
  if (!parts) throw noLayout();
  const month =
    Number(parts[2]) ||
    1 +
      ['jan', 'feb', 'mar', 'apr', 'may', 'jun', 'jul', 'aug', 'sep', 'oct', 'nov', 'dec'].indexOf(
        parts[2]!.slice(0, 3).toLowerCase(),
      );
  const pad = (n: number) => String(n).padStart(2, '0');
  const hour = parts[6]
    ? (Number(parts[4]) % 12) + (parts[6].toLowerCase() === 'pm' ? 12 : 0)
    : Number(parts[4] ?? 0);
  return (
    parts[3] +
    '-' +
    pad(month) +
    '-' +
    pad(Number(parts[1])) +
    'T' +
    pad(hour) +
    ':' +
    (parts[5] ?? '00') +
    ':00+05:30'
  );
}

const rupees = z
  .string()
  .max(40)
  .regex(/^(?:₹|INR)?\s*[\d,]+(?:\.\d{1,2})?$/);
export const pageSchema = z
  .strictObject({
    key: z.string().regex(/^[\w-]{1,120}$/),
    number: z
      .string()
      .regex(/^[\w.-]{3,120}$/)
      .optional(),
    date: z.string().max(60),
    status: z.enum(['DELIVERED', 'CANCELLED', 'PARTIAL', 'UNKNOWN']),
    deliveredCount: z.int().positive().max(500).optional(),
    refundCompleted: z.literal(true).optional(),
    refundAmount: rupees.optional(),
    summaryOnly: z.literal(true).optional(),
    total: rupees.optional(),
    discount: rupees.optional(),
    itemTotal: rupees.optional(),
    redeemed: rupees.optional(),
    deliveryFee: rupees.optional(),
    items: z
      .array(
        z
          .strictObject({
            name: z.string().trim().min(1).max(250),
            quantity: z.int().positive().max(9999).optional(),
            outOfStock: z.literal(true).optional(),
            amount: rupees,
            pack: z.string().trim().min(1).max(60).optional(),
          })
          .refine((item) => item.outOfStock || item.quantity != null),
      )
      .max(500),
  })
  .refine((page) => {
    if (page.refundAmount && !page.refundCompleted) return false;
    if (page.summaryOnly)
      return (
        !!page.number &&
        !!page.total &&
        page.deliveredCount == null &&
        !page.items.length &&
        (page.status === 'DELIVERED' || page.status === 'CANCELLED')
      );
    if (!page.items.length) return false;
    const count = page.items.filter((i) => !i.outOfStock).length;
    if (page.status === 'PARTIAL')
      return page.deliveredCount === count && count < page.items.length;
    return (
      page.deliveredCount == null && (page.status !== 'DELIVERED' || count === page.items.length)
    );
  });

class ZeptoAdapter implements MerchantAdapter {
  code = 'zepto';
  // Before invoice provenance was recorded, only the tax table reader emitted
  // local receipt keys with a unit MRP on every line. Require explicit review.
  legacyInvoice(order: InvoiceOrder) {
    return (
      !order.sourceUrl &&
      !order.externalReference &&
      !order.snapshotComplete &&
      order.status === 'UNKNOWN' &&
      order.fulfilmentStatus === 'UNKNOWN' &&
      order.sourceDeliveredPaise == null &&
      !order.shipments.length &&
      order.items.every(
        (i) =>
          /^receipt-[a-f0-9]{18}:[1-9]\d*$/.test(i.sourceKey) &&
          i.unitMrpPaise != null &&
          i.fulfilmentStatus === 'UNKNOWN',
      )
    );
  }
  availability = {
    automatic: true,
    reason:
      'On-demand Selenium scan or optional paired Chrome companion. Review orders before saving.',
  };
  normaliseProduct(name: string, pack?: string) {
    return { originalName: name, packText: pack };
  }
  shipments(order: ParsedOrder) {
    return order.shipments ?? [];
  }
  refunds(order: ParsedOrder) {
    return order.refunds ?? [];
  }
  discounts(order: ParsedOrder) {
    return order.adjustments ?? [];
  }
  validate(raw: unknown, kind?: FileInput['kind']) {
    const order = orderImportSchema.parse(raw);
    if (order.merchantCode !== this.code || (!order.items?.length && kind !== 'zepto-view'))
      throw new LocalError('A Zepto order with at least one product is required.');
    return order;
  }
  async discover(file: FileInput) {
    const data = decode(file);
    if (['pdf', 'png', 'jpg', 'jpeg'].includes(file.kind)) {
      const text = await nativeText(data);
      if (file.kind === 'pdf' && /^\s*(?:tax\s+)?credit\s+note\b/im.test(text))
        throw new LocalError(
          'Credit notes cannot be imported as purchases. Select the invoice only.',
        );
      if (file.kind === 'pdf' && isZeptoInvoice(text)) {
        const invoice = readZeptoInvoice(await nativeText(data, 'layout'));
        const order = this.receipt(
          invoice.number,
          invoice.date,
          'UNKNOWN',
          invoice.rows,
          invoice.invoiceValue,
        );
        for (const [index, item] of order.items!.entries()) {
          item.unitMrpPaise = String(parseINR(invoice.rows[index]!.unitMrp));
        }
        order.sourceMerchandisePaise = String(invoice.itemTotal);
        return { orders: [order], invoice: true };
      }
      try {
        return { orders: [this.extract(text)] };
      } catch (e) {
        if (file.kind !== 'pdf') throw e;
        return { orders: [this.extract(await nativeText(data, 'ocr'))] };
      }
    }
    const text = new TextDecoder('utf8', { fatal: true }).decode(data);
    if (file.kind === 'zepto-view') {
      const page = pageSchema.parse(JSON.parse(text));
      const order = this.receipt(
        page.number ?? page.key,
        page.date,
        page.status,
        page.items,
        page.total,
        page.discount,
      );
      order.sourceUrl = 'https://www.zepto.com/order/' + page.key;
      if (page.number && page.number !== page.key) order.externalReference = page.key;
      // Use the bill's explicit subtotal. Recognised product lines alone may be incomplete.
      order.sourceMerchandisePaise = page.itemTotal ? String(parseINR(page.itemTotal)) : null;
      const delivered = order.items!.filter((i) => i.fulfilmentStatus === 'DELIVERED');
      order.sourceDeliveredPaise =
        page.status === 'PARTIAL'
          ? String(sumPaise(delivered.map((i) => BigInt(i.linePurchasePaise!))))
          : page.status === 'DELIVERED'
            ? order.sourceMerchandisePaise
            : null;
      // A completion badge establishes the refund state. The product price
      // alone cannot confirm how much was credited.
      if (page.refundCompleted) {
        const excluded = order.items!.filter((i) => i.fulfilmentStatus === 'OUT_OF_STOCK');
        const amount = page.refundAmount ? String(parseINR(page.refundAmount)) : null;
        const single = page.status === 'PARTIAL' && excluded.length === 1 ? excluded[0] : undefined;
        const related =
          single && (amount == null || single.linePurchasePaise === amount) ? single : undefined;
        order.refunds = [
          {
            sourceKey: 'order-refund',
            status: 'COMPLETED',
            source: 'MERCHANT_ORDER',
            confirmedPaise: amount,
            itemKey: related?.sourceKey,
            reason: related ? 'Out of stock' : undefined,
          },
        ];
      }
      if (page.redeemed || page.deliveryFee) {
        order.adjustments = [];
        if (page.redeemed)
          order.adjustments.push({
            sourceKey: 'bill-z-coins',
            type: 'REWARD_REDEMPTION',
            description: 'Z-Coins',
            amountPaise: String(-parseINR(page.redeemed)),
            includedInOrderTotal: true,
            includedInMerchandise: false,
          });
        if (page.deliveryFee)
          order.adjustments.push({
            sourceKey: 'bill-delivery',
            type: 'DELIVERY_FEE',
            description: 'Delivery fee',
            amountPaise: String(parseINR(page.deliveryFee)),
            includedInOrderTotal: true,
            includedInMerchandise: false,
          });
      }
      return { orders: [order] };
    }
    if (file.kind === 'json') {
      const json = JSON.parse(text);
      return {
        orders: Array.isArray(json) ? json : Array.isArray(json?.orders) ? json.orders : [json],
      };
    }
    if (file.kind === 'csv') return { orders: csvOrders(text, this.code) };
    return { orders: [this.extract(file.kind === 'txt' ? text : visibleText(text))] };
  }
  extract(text: string): OrderImport {
    const lines = text
      .split(/\r?\n/)
      .map((l) => l.trim())
      .filter(Boolean);
    const field = (rx: RegExp) => lines.map((l) => rx.exec(l)?.[1]?.trim()).find(Boolean);
    const orderId = field(/^order\s*(?:id|number|no\.?|#)\s*[:#-]?\s*([\w.-]+)$/i);
    const date = field(
      /^(?:order date|ordered on|placed on|order placed on|date)\s*[:–-]?\s*(.+)$/i,
    );
    const header = lines.findIndex((s) =>
      /^(?:item|product|description)(?: name)?\s+(?:qty|quantity)\s+(?:line total|amount|total)$/i.test(
        s,
      ),
    );
    if (!orderId || !date || header < 0) throw noLayout();
    const rows: z.infer<typeof pageSchema>['items'] = [];
    const delivered = lines.some((l) => /^(?:order )?status\s*[:–-]?\s*delivered$/i.test(l));
    const cancelled = lines.some((l) => /^(?:order )?status\s*[:–-]?\s*cancelled$/i.test(l));
    if (delivered && cancelled) throw noLayout();
    for (const l of lines.slice(header + 1)) {
      if (
        /^(?:sub\s*total|grand total|total|discount|delivery|tax|handling|amount paid|coupon|savings)\b/i.test(
          l,
        )
      )
        break;
      if (/^[-=]+$/.test(l)) continue;
      const parts = /^(.{1,160}?)\s+(\d{1,4})\s+((?:₹|INR)?\s*[\d,]+(?:\.\d{1,2})?)$/.exec(l);
      if (!parts || /^\d{1,2}[.:)]\s*$/.test(parts[1]!)) throw noLayout();
      rows.push({ name: parts[1]!, quantity: Number(parts[2]), amount: parts[3]! });
    }
    if (!rows.length) throw noLayout();
    const total = field(
      /^(?:grand total|order total|total amount|total)\s*[:–-]?\s*((?:₹|INR)?\s*[\d,]+(?:\.\d{1,2})?)$/i,
    );
    const discount = field(/^(?:total )?discount\s*[:–-]?\s*((?:₹|INR)?\s*[\d,]+(?:\.\d{1,2})?)$/i);
    return this.receipt(
      orderId,
      date,
      cancelled ? 'CANCELLED' : delivered ? 'DELIVERED' : 'UNKNOWN',
      rows,
      total,
      discount,
    );
  }
  private receipt(
    orderId: string,
    date: string,
    status: z.infer<typeof pageSchema>['status'],
    rows: z.infer<typeof pageSchema>['items'],
    total?: string,
    discount?: string,
  ): OrderImport {
    const items: NonNullable<OrderImport['items']> = [];
    const counts = new Map<string, number>();
    for (const row of rows) {
      const name = row.name,
        key = digest((row.pack ? name + ' ' + row.pack : name).toLowerCase()).slice(0, 18);
      const pack =
        row.pack ??
        name.match(
          /(?:\d+\s*[x×]\s*)?\d+(?:\.\d+)?\s*(?:kg|g|gm|ml|ltr|l|pcs|pieces|dozen)$/i,
        )?.[0];
      counts.set(key, (counts.get(key) ?? 0) + 1);
      items.push({
        sourceKey: occurrenceKey('receipt-' + key, counts.get(key)!),
        product: {
          ...this.normaliseProduct(name, pack),
          identityHint: pack ? undefined : orderId + '-' + key,
        },
        packsOrdered: row.quantity,
        linePurchasePaise: String(parseINR(row.amount)),
        fulfilmentStatus:
          status === 'CANCELLED'
            ? 'CANCELLED'
            : row.outOfStock
              ? 'OUT_OF_STOCK'
              : status === 'PARTIAL'
                ? 'DELIVERED'
                : status,
        ...(row.outOfStock ? { packsDelivered: 0, deliveredLinePaise: '0' } : {}),
      });
    }
    const sum = sumPaise(items.map((i) => BigInt(i.linePurchasePaise!)));
    return {
      merchantCode: this.code,
      externalOrderId: orderId,
      placedAt: dateLabel(date),
      sourceTimezone: 'Asia/Kolkata',
      items,
      status: status === 'DELIVERED' || status === 'PARTIAL' ? 'COMPLETED' : status,
      fulfilmentStatus: status,
      listedPaise: total ? String(parseINR(total)) : null,
      sourceDiscountsPaise: discount ? String(parseINR(discount)) : null,
      sourceMerchandisePaise: String(sum),
      sourceDeliveredPaise: status === 'DELIVERED' ? String(sum) : null,
      snapshotComplete: false,
    };
  }
}
export const adapters: Record<string, MerchantAdapter> = { zepto: new ZeptoAdapter() };
