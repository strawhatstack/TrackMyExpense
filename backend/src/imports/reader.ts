import { execFile } from 'node:child_process';
import { resolve } from 'node:path';
import { parse } from 'csv-parse/sync';
import { Parser } from 'htmlparser2';
import { z } from 'zod';
import { parseINR, type OrderImport } from '@trackmyexpense/shared';
import { LocalError } from '../api/common.js';

export const fileSchema = z.strictObject({
  kind: z.enum(['pdf', 'jpg', 'jpeg', 'png', 'txt', 'html', 'htm', 'csv', 'json', 'zepto-view']),
  data: z.string().min(4).max(13981016).base64(),
});
export type FileInput = z.infer<typeof fileSchema>;
export function decode(file: FileInput) {
  const data = Buffer.from(file.data, 'base64');
  if (data.length > 10 * 1024 * 1024 || !data.length)
    throw new LocalError('Each file must be between 1 byte and 10 MB.');
  if (file.kind === 'pdf' && data.subarray(0, 5).toString() !== '%PDF-')
    throw new LocalError('Invalid PDF.');
  if (file.kind === 'png' && data.readUInt32BE(0) !== 0x89504e47)
    throw new LocalError('Invalid PNG.');
  if (['jpeg', 'jpg'].includes(file.kind) && data.readUInt16BE(0) !== 0xffd8)
    throw new LocalError('Invalid JPEG.');
  return data;
}
export function nativeText(
  data: Buffer,
  mode: 'text' | 'ocr' | 'layout' = 'text',
): Promise<string> {
  return new Promise((done, reject) => {
    const proc = execFile(
      resolve(import.meta.dirname, '../../dist/receipt-reader'),
      mode === 'text' ? [] : ['--' + mode],
      { timeout: 45000, maxBuffer: 2 * 1024 * 1024 },
      (e, text) => {
        if (e)
          reject(
            new LocalError(
              'Local document reader failed. Check the file and rebuild the macOS reader.',
            ),
          );
        else done(text);
      },
    );
    proc.stdin?.on('error', () => undefined);
    proc.stdin?.end(data);
  });
}
export function visibleText(html: string) {
  let skip = 0,
    out = '';
  const ignored = new Set(['script', 'style', 'template', 'noscript', 'svg', 'head']);
  const parser = new Parser({
    onopentag(tag) {
      if (ignored.has(tag)) skip++;
      if (!skip && tag === 'br') out += '\n';
    },
    ontext(s) {
      if (!skip) out += s;
    },
    onclosetag(tag) {
      if (ignored.has(tag)) skip--;
      if (!skip) {
        if (['div', 'li', 'tr', 'p', 'h1', 'h2', 'h3', 'section'].includes(tag)) out += '\n';
        if (['td', 'th'].includes(tag)) out += '\t';
      }
    },
  });
  parser.end(html);
  return out;
}
const asPaise = (s?: string) => (s ? String(parseINR(s)) : null);
const rowSchema = z.object({
  orderId: z.string().min(1),
  placedAt: z.iso.datetime({ offset: true }),
  product: z.string().min(1),
  lineTotal: z.string().min(1),
  lineKey: z.string().min(1),
  pack: z.string().optional(),
  quantity: z.string().regex(/^\d+$/),
  status: z.enum(['DELIVERED', 'CANCELLED', 'OUT_OF_STOCK', 'PARTIAL', 'PENDING', 'UNKNOWN']),
  deliveryTotal: z.string().optional(),
  delivered: z.string().regex(/^\d*$/).optional(),
  orderTotal: z.string().optional(),
  brand: z.string().optional(),
  discount: z.string().optional(),
  shipment: z.string().regex(/^\d*$/).optional(),
  productId: z.string().optional(),
  variant: z.string().optional(),
  orderStatus: z.enum(['COMPLETED', 'CANCELLED', 'IN_PROGRESS', 'UNKNOWN', '']).optional(),
});
export function csvOrders(text: string, merchantCode: string) {
  const rows = z
    .array(rowSchema)
    .max(5000)
    .parse(
      parse(text, {
        columns: true,
        bom: true,
        trim: true,
        skip_empty_lines: true,
        max_record_size: 8192,
      }),
    );
  const orders = new Map<string, OrderImport>();
  for (const row of rows) {
    const order: OrderImport = orders.get(row.orderId) ?? {
      merchantCode,
      externalOrderId: row.orderId,
      placedAt: row.placedAt,
      sourceTimezone: 'Asia/Kolkata',
      status: row.orderStatus || 'UNKNOWN',
      listedPaise: asPaise(row.orderTotal),
      items: [],
      shipments: [],
      payments: [],
      adjustments: [],
      refunds: [],
      rewards: [],
      snapshotComplete: false,
    };
    if (
      row.orderStatus &&
      row.orderStatus !== 'UNKNOWN' &&
      order.status !== 'UNKNOWN' &&
      order.status !== row.orderStatus
    )
      throw new LocalError('Conflicting order statuses.');
    if (row.orderStatus && order.status === 'UNKNOWN') order.status = row.orderStatus;
    if (
      order.placedAt !== row.placedAt ||
      (order.listedPaise != null && row.orderTotal && asPaise(row.orderTotal) !== order.listedPaise)
    )
      throw new LocalError('Rows disagree on the order date or amount.');
    order.listedPaise ??= asPaise(row.orderTotal);
    const sequence = row.shipment ? Number(row.shipment) : undefined;
    if (sequence && !order.shipments!.some((s) => s.sequence === sequence))
      order.shipments!.push({ sequence });
    order.items!.push({
      sourceKey: row.lineKey,
      shipmentSequence: sequence,
      product: {
        originalName: row.product,
        packText: row.pack || null,
        brand: row.brand || null,
        externalProductId: row.productId || null,
        variant: row.variant || null,
        identityHint: !row.pack && !row.productId ? row.orderId + ':' + row.lineKey : undefined,
      },
      packsOrdered: Number(row.quantity),
      packsDelivered: row.delivered
        ? Number(row.delivered)
        : row.status === 'DELIVERED'
          ? Number(row.quantity)
          : undefined,
      linePurchasePaise: asPaise(row.lineTotal),
      deliveredLinePaise: asPaise(row.deliveryTotal),
      discountPaise: asPaise(row.discount),
      fulfilmentStatus: row.status,
    });
    orders.set(row.orderId, order);
  }
  for (const order of orders.values()) {
    const items = order.items!;
    if (
      items.some(
        (i) =>
          (i.fulfilmentStatus === 'DELIVERED' && i.packsDelivered !== i.packsOrdered) ||
          (['CANCELLED', 'OUT_OF_STOCK'].includes(i.fulfilmentStatus!) &&
            (i.packsDelivered || BigInt(i.deliveredLinePaise ?? 0) > 0n)) ||
          (i.fulfilmentStatus === 'DELIVERED' &&
            i.deliveredLinePaise != null &&
            i.deliveredLinePaise !== i.linePurchasePaise),
      )
    )
      throw new LocalError('Conflicting delivery counts.');
    const known = items.every(
      (i) =>
        i.fulfilmentStatus === 'DELIVERED' ||
        i.fulfilmentStatus === 'OUT_OF_STOCK' ||
        i.fulfilmentStatus === 'CANCELLED' ||
        i.deliveredLinePaise != null,
    );
    order.sourceMerchandisePaise = String(
      items.reduce((sum, i) => sum + BigInt(i.linePurchasePaise!), 0n),
    );
    if (items.every((i) => i.discountPaise != null))
      order.sourceDiscountsPaise = String(
        items.reduce((sum, i) => sum + BigInt(i.discountPaise!), 0n),
      );
    if (known) {
      order.sourceDeliveredPaise = String(
        items.reduce(
          (n, i) =>
            n +
            BigInt(
              i.fulfilmentStatus === 'DELIVERED'
                ? i.linePurchasePaise!
                : (i.deliveredLinePaise ?? '0'),
            ),
          0n,
        ),
      );
      order.fulfilmentStatus = items.every((i) => i.fulfilmentStatus === 'DELIVERED')
        ? 'DELIVERED'
        : items.some(
              (i) =>
                i.fulfilmentStatus === 'DELIVERED' ||
                i.fulfilmentStatus === 'PARTIAL' ||
                i.packsDelivered,
            )
          ? 'PARTIAL'
          : items.every((i) => i.fulfilmentStatus === 'CANCELLED')
            ? 'CANCELLED'
            : items.every((i) => ['CANCELLED', 'OUT_OF_STOCK'].includes(i.fulfilmentStatus!))
              ? 'OUT_OF_STOCK'
              : 'UNKNOWN';
    }
  }
  return [...orders.values()];
}
