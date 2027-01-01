import { Router } from 'express';
import { z } from 'zod';
import { calculateOrder } from '../domain/accounting.js';
import {
  stringifyIntegers,
  sumPaise,
  formatINR,
  type ParsedOrder,
  type Preview,
  type ScanEvent,
  type SyncProgress,
  type OrderImport,
} from '@trackmyexpense/shared';
import { database as db } from '../database.js';
import { adapters } from '../imports/adapter.js';
import { fileSchema } from '../imports/reader.js';
import { scanZepto } from '../imports/zeptoScan.js';
import { importOrder } from '../persistence/orders.js';
import { ImportConflict } from '../persistence/identity.js';
import { startSync, finishSync, recordIssue } from '../persistence/sync.js';
import { queue, digest } from '../services/classify.js';
import { day, preferences, LocalError, id } from './common.js';

// Apply the same accounting rules to source evidence before any database writes.
function review(order: ParsedOrder) {
  return calculateOrder({
    ...order,
    status: order.status ?? 'UNKNOWN',
    fulfilmentStatus: order.fulfilmentStatus ?? 'UNKNOWN',
    listedPaise: order.listedPaise ?? null,
    sourceMerchandisePaise: order.sourceMerchandisePaise ?? null,
    sourceDeliveredPaise: order.sourceDeliveredPaise ?? null,
    sourceDiscountsPaise: order.sourceDiscountsPaise ?? null,
    sourceChargesPaise: order.sourceChargesPaise ?? null,
    shipments: (order.shipments ?? []).map((s) => ({
      id: String(s.sequence),
      status: s.status ?? 'UNKNOWN',
    })),
    items: (order.items ?? []).map((i) => ({
      id: i.sourceKey,
      shipmentId: String(i.shipmentSequence),
      fulfilmentStatus: i.fulfilmentStatus ?? 'UNKNOWN',
      isFlyer: !!i.isFlyer,
      isFree: !!i.isFree,
      packsOrdered: i.packsOrdered ?? null,
      packsDelivered: i.packsDelivered ?? null,
      linePurchasePaise: i.linePurchasePaise ?? null,
      deliveredLinePaise: i.deliveredLinePaise ?? null,
      discountPaise: i.discountPaise ?? null,
    })),
    adjustments: (order.adjustments ?? []).map((a) => ({
      ...a,
      orderItemId: a.itemKey ?? null,
      amountPaise: a.amountPaise ?? null,
      includedInMerchandise: a.includedInMerchandise ?? null,
      includedInOrderTotal: a.includedInOrderTotal ?? null,
    })),
    payments: (order.payments ?? []).map((p) => ({
      ...p,
      amountPaise: p.amountPaise ?? null,
      reconciliationStatus: p.reconciliationStatus ?? 'UNKNOWN',
    })),
    refunds: (order.refunds ?? []).map((r) => ({
      ...r,
      expectedPaise: r.expectedPaise ?? null,
      confirmedPaise: r.confirmedPaise ?? null,
    })),
    rewards: (order.rewards ?? []).map((r) => ({
      ...r,
      equivalentPaise: r.equivalentPaise ?? null,
    })),
  });
}
type Entry = {
  wire: OrderImport;
  hash: string;
  duplicate: boolean;
  invoice?: 'saved' | 'delivered';
};
type Batch = {
  expires: number;
  entries: Entry[];
  merchant: string;
  cutoff: string;
  discovered?: number;
};
const batches = new Map<string, Batch>();
let active: SyncProgress | null = null;
let cancelling = false;
let browserScan: AbortController | undefined;
export const syncing = () => active?.state === 'running' || !!browserScan;
export function cancelBrowserScan() {
  browserScan?.abort();
}
export function clearPreviews() {
  batches.clear();
  active = null;
}
const timer = setInterval(() => {
  for (const [key, b] of batches) if (Date.now() > b.expires) batches.delete(key);
}, 60000);
timer.unref();

const files = z.strictObject({ merchant: id, files: z.array(fileSchema).min(1).max(30) });
export const imports = Router();
imports.get('/imports/availability', (_req, res) => {
  res.json(Object.values(adapters).map((a) => ({ code: a.code, ...a.availability })));
});
imports.post('/imports/preview', async (req, res) => {
  res.json(await preparePreview(files.parse(req.body), () => res.destroyed));
});

// The request owns the window. Aborting the response discards any unsaved
// progress. Only the existing confirmed import endpoint can write orders.
imports.post('/imports/zepto/scan', async (req, res) => {
  z.strictObject({}).parse(req.body);
  if (syncing()) throw new LocalError('Another import or scan is running.', 409);
  const controller = new AbortController();
  browserScan = controller;
  res.once('close', () => controller.abort());
  res.type('application/x-ndjson');
  const send = (event: ScanEvent) => {
    if (!res.destroyed) res.write(JSON.stringify(event) + '\n');
  };
  const progress = (message: string) => send({ kind: 'progress', message });
  try {
    const { cutoff } = await preferences();
    const { orders, notices, discovered, oldest } = await scanZepto(
      cutoff,
      controller.signal,
      progress,
    );
    controller.signal.throwIfAborted();
    progress('Checking the scanned orders and duplicates on this Mac…');
    if ((await preferences()).cutoff !== cutoff)
      throw new LocalError('Import date changed. Start a new scan.');
    const preview = await preparePreview(
      {
        merchant: 'zepto',
        files: orders.map((order) => ({
          kind: 'zepto-view',
          data: Buffer.from(JSON.stringify(order)).toString('base64'),
        })),
      },
      () => res.destroyed,
      discovered,
    );
    if (preview) {
      preview.errors.push(...notices);
      const duplicates = preview.records.filter((record) => record.duplicate).length;
      const available = preview.records.length - duplicates;
      const entries = batches.get(preview.id)?.entries ?? [];
      const delivered = entries.filter((e) => e.wire.fulfilmentStatus === 'DELIVERED').length;
      const partial = entries.filter((e) => e.wire.fulfilmentStatus === 'PARTIAL').length;
      const cancelled = entries.filter((e) => e.wire.fulfilmentStatus === 'CANCELLED').length;
      const unknown = entries.filter((e) => e.wire.fulfilmentStatus === 'UNKNOWN').length;
      if (unknown)
        preview.errors.push(
          unknown +
            (unknown === 1 ? ' order has' : ' orders have') +
            ' no clear delivery status. If saved, find these under Orders → Unverified.',
        );
      send({
        kind: 'preview',
        preview,
        notice:
          [
            discovered + (discovered === 1 ? ' entry found' : ' entries found'),
            available + ' to review',
            duplicates + (duplicates === 1 ? ' duplicate' : ' duplicates'),
            discovered - preview.records.length + ' skipped',
          ].join(' · ') +
          '. ' +
          delivered +
          ' delivered' +
          (partial ? ', ' + partial + ' partially delivered' : '') +
          (cancelled ? ', ' + cancelled + ' cancelled' : '') +
          ' in preview, including duplicates.' +
          (oldest ? ' Oldest date found in range was ' + oldest + '.' : ''),
      });
    }
  } catch (e) {
    send({
      kind: 'error',
      message:
        e instanceof LocalError
          ? e.message
          : 'Chrome did not finish the scan. Check the window and start again.',
    });
  } finally {
    browserScan = undefined;
    res.end();
  }
});

async function preparePreview(
  payload: z.infer<typeof files>,
  closed: () => boolean,
  discovered?: number,
) {
  if (
    payload.files.reduce((size, f) => size + Buffer.byteLength(f.data, 'base64'), 0) >
    20 * 1024 * 1024
  )
    throw new LocalError('Select at most 20 MB of files at once.', 413);
  const adapter = Object.values(adapters).find((a) => a.code === payload.merchant);
  if (!adapter) throw new LocalError('No file reader is registered for this merchant.');
  const { cutoff } = await preferences();
  const result: Preview = { id: crypto.randomUUID(), records: [], errors: [] };
  const entries: Entry[] = [],
    seen = new Set<string>(),
    orders = new Set<string>();
  for (const [index, file] of payload.files.entries()) {
    if (closed()) return;
    const prefix = (file.kind === 'zepto-view' ? 'Zepto page ' : 'File ') + (index + 1);
    try {
      const { orders: raw, invoice = false } = await adapter.discover(file);
      if (!raw.length || raw.length + entries.length > 300)
        throw new LocalError('Select a batch containing 1–300 orders.');
      for (const [n, record] of raw.entries()) {
        try {
          const order = adapter.validate(record, file.kind);
          if (day(order.placedAt) < cutoff) throw new LocalError('Before the configured cutoff.');
          if (order.items!.length > 500) throw new LocalError('More than 500 lines in one order.');
          const wire: OrderImport = JSON.parse(JSON.stringify(order, stringifyIntegers));
          const clean = (value: string | null | undefined) => {
            if (!value) return null;
            const url = new URL(value);
            return url.username || url.password ? null : url.origin + url.pathname;
          };
          wire.sourceUrl = clean(wire.sourceUrl);
          for (const item of wire.items!) {
            item.product.productUrl = clean(item.product.productUrl);
            item.product.imageUrl = clean(item.product.imageUrl);
          }
          const hash = digest(wire),
            duplicate =
              seen.has(hash) || !!(await db.importReceipt.findUnique({ where: { digest: hash } }));
          seen.add(hash);
          const items = order.items!,
            warnings: string[] = [];
          if (invoice)
            warnings.push(
              'Check the invoice date and skip purchases already imported from Chrome. Confirm delivery only if you received every item.',
            );
          const evaluation = review(order);
          if (orders.has(order.externalOrderId) && !duplicate)
            warnings.push('More than one version of this order. Check the line identities.');
          orders.add(order.externalOrderId);
          if (evaluation.differences.length)
            warnings.push(
              'Check discrepancies in ' +
                evaluation.differences.map((s) => s.replaceAll('_', ' ').toLowerCase()).join(', ') +
                '.',
            );
          if (order.status === 'CANCELLED' || order.fulfilmentStatus === 'CANCELLED')
            warnings.push('Cancelled order. No merchandise spend.');
          if (!items.length)
            warnings.push(
              (order.fulfilmentStatus === 'DELIVERED' ? 'Delivered' : 'Cancelled') +
                ' · Summary only. Check the date and bill. No products will be added until the full item list can be read.',
            );
          if (order.fulfilmentStatus === 'PARTIAL') {
            const count = items.filter((i) => i.fulfilmentStatus === 'DELIVERED').length;
            warnings.push(
              count +
                ' of ' +
                items.length +
                ' items delivered.' +
                (order.sourceDeliveredPaise != null
                  ? ' Delivered merchandise · ' + formatINR(order.sourceDeliveredPaise)
                  : ''),
            );
          }
          if (
            !invoice &&
            items.some((i) => !i.fulfilmentStatus || i.fulfilmentStatus === 'UNKNOWN')
          )
            warnings.push('Delivery is unverified for some lines.');
          if (!invoice && file.kind !== 'zepto-view' && !order.snapshotComplete)
            warnings.push('Partial record. Missing values stay unknown.');
          if (!invoice && !['json', 'csv', 'zepto-view'].includes(file.kind))
            warnings.push('Unverified layout. Check every item before importing.');
          const total = sumPaise(items.map((i) => i.linePurchasePaise ?? null));
          const discounts = adapter.discounts(order) ?? [];
          const reduction = discounts.filter(
            (a) => a.amountPaise != null && a.amountPaise < 0n && a.type !== 'REWARD_REDEMPTION',
          );
          const discount =
            evaluation.totals.totalDiscountsPaise ??
            (reduction.length
              ? sumPaise(reduction.map((a) => -a.amountPaise!))
              : items.some((i) => i.discountPaise != null)
                ? sumPaise(items.map((i) => i.discountPaise ?? 0n))
                : null);
          const amount = order.listedPaise;
          if (amount == null) warnings.push('No listed order amount.');
          if (total == null) warnings.push('Some line totals are missing.');
          else if (
            invoice &&
            order.sourceMerchandisePaise != null &&
            total !== order.sourceMerchandisePaise
          ) {
            const difference = total - order.sourceMerchandisePaise;
            warnings.push(
              'Line amounts add up to ' +
                formatINR(total) +
                ', ' +
                formatINR(difference < 0n ? -difference : difference) +
                (difference < 0n ? ' below' : ' above') +
                ' the printed item total.',
            );
          } else if (items.length && amount != null && total !== amount)
            warnings.push('Line totals differ from the listed amount. Check adjustments.');
          if (
            !invoice &&
            file.kind !== 'zepto-view' &&
            !order.payments?.some((p) => p.status === 'CONFIRMED')
          )
            warnings.push('No confirmed payment.');
          if (
            (await db.order.findFirst({
              where: {
                externalOrderId: order.externalOrderId,
                merchant: { code: order.merchantCode },
              },
              select: { id: true },
            })) &&
            !duplicate
          )
            warnings.push('Existing order. New evidence will be merged.');
          result.records.push({
            index: entries.length,
            order: order.externalOrderId,
            date: order.placedAt.toISOString(),
            amount: amount?.toString() ?? null,
            discount: discount?.toString() ?? null,
            duplicate,
            invoice,
            warnings,
            products: items.map((i) =>
              [
                i.product.originalName,
                i.product.packText,
                i.packsOrdered != null ? '× ' + i.packsOrdered : '',
                i.linePurchasePaise == null ? 'Unknown price' : formatINR(i.linePurchasePaise),
                invoice ? '' : i.fulfilmentStatus?.toLowerCase().replaceAll('_', ' '),
              ]
                .filter(Boolean)
                .join(' · '),
            ),
            evidence: [
              ...((invoice || file.kind === 'zepto-view') && order.sourceMerchandisePaise != null
                ? ['Item total · ' + formatINR(order.sourceMerchandisePaise)]
                : []),
              ...adapter
                .shipments(order)!
                .map((s) => 'Shipment ' + s.sequence + ' · ' + (s.status ?? 'Unknown')),
              ...discounts.map(
                (a) =>
                  a.type.replaceAll('_', ' ') +
                  ' · ' +
                  (a.amountPaise == null ? 'Unknown' : formatINR(a.amountPaise)),
              ),
              ...(order.payments ?? []).map(
                (p) =>
                  'Payment · ' +
                  p.status +
                  ' · ' +
                  (p.amountPaise == null ? 'Unknown' : formatINR(p.amountPaise)),
              ),
              ...adapter
                .refunds(order)!
                .map(
                  (r) =>
                    'Refund · ' +
                    r.status +
                    ' · ' +
                    (r.confirmedPaise != null
                      ? formatINR(r.confirmedPaise)
                      : r.expectedPaise != null
                        ? formatINR(r.expectedPaise) + ' expected'
                        : 'Unknown'),
                ),
            ],
          });
          entries.push({ wire, hash, duplicate, invoice: invoice ? 'saved' : undefined });
        } catch (e) {
          result.errors.push(
            prefix +
              ', order ' +
              (n + 1) +
              ' — ' +
              (e instanceof LocalError
                ? e.message
                : 'Invalid or ambiguous fields. Compare with the import guide.'),
          );
        }
      }
    } catch (e) {
      result.errors.push(
        prefix +
          ' — ' +
          (e instanceof LocalError ? e.message : 'Unsupported or malformed document.'),
      );
    }
  }
  if (entries.length) {
    if (batches.size >= 4) batches.delete(batches.keys().next().value!);
    batches.set(result.id, {
      expires: Date.now() + 900000,
      entries,
      merchant: adapter.code,
      cutoff,
      discovered,
    });
  }
  return result;
}
imports.delete('/imports/:id', (req, res) => {
  batches.delete(id.parse(req.params.id));
  res.json({ discarded: true });
});

async function processBatch(batch: Batch, progress: SyncProgress) {
  const run = await startSync(batch.merchant, batch.cutoff);
  try {
    const before = await db.product.count({ where: { merchantId: run.merchantId } });
    for (const entry of batch.entries) {
      if (cancelling) break;
      try {
        if (
          entry.duplicate ||
          (await db.importReceipt.findUnique({ where: { digest: entry.hash } }))
        ) {
          progress.skipped++;
          continue;
        }
        const saved = await importOrder(entry.wire, entry.hash, entry.invoice);
        if (saved.created) progress.imported++;
        else progress.updated++;
        if (saved.differences.length)
          await recordIssue(run.id, 'RECONCILIATION', 'WARNING', saved.orderId);
        if (!entry.wire.snapshotComplete)
          await recordIssue(run.id, 'INCOMPLETE_SNAPSHOT', 'INFO', saved.orderId);
      } catch (error) {
        progress.failed++;
        await recordIssue(
          run.id,
          error instanceof ImportConflict ? 'IDENTITY_CONFLICT' : 'PERSISTENCE_ERROR',
          'ERROR',
        );
      }
    }
    const changed = progress.imported + progress.updated;
    const [after, awaiting] = await Promise.all([
      db.product.count({ where: { merchantId: run.merchantId } }),
      db.product.count({ where: { merchantId: run.merchantId, currentClassificationId: null } }),
    ]);
    if (cancelling) await db.syncRun.update({ where: { id: run.id }, data: { cancelled: true } });
    await finishSync(run.id, {
      status:
        cancelling || progress.failed
          ? changed
            ? 'PARTIAL'
            : 'FAILED'
          : changed
            ? 'COMPLETED'
            : 'PARTIAL',
      ordersDiscovered: batch.discovered ?? progress.total,
      ordersImported: progress.imported,
      ordersUpdated: progress.updated,
      ordersSkipped: progress.skipped,
      ordersFailed: progress.failed,
      productsDiscovered: Math.max(0, after - before),
      productsAwaitingClassification: awaiting,
      errorType: progress.failed ? 'PERSISTENCE_ERROR' : undefined,
    });
    if (changed && (await preferences()).autoClassify)
      await queue('pending').catch(() => undefined);
    progress.state = cancelling
      ? 'cancelled'
      : progress.failed
        ? changed
          ? 'partial'
          : 'failed'
        : changed
          ? 'complete'
          : 'unchanged';
    progress.message = cancelling
      ? 'Stopped after the last committed order.'
      : changed
        ? 'Processed ' + changed + (changed === 1 ? ' order.' : ' orders.')
        : progress.failed
          ? 'No orders imported. Check sync history.'
          : 'No new records.';
  } catch (error) {
    await db.syncRun.updateMany({
      where: { id: run.id, status: 'RUNNING' },
      data: {
        status: 'FAILED',
        completedAt: new Date(),
        errorSummary: 'Import interrupted. Review orders before retrying.',
      },
    });
    throw error;
  }
}
imports.post('/sync/start', async (req, res) => {
  const pick = z
    .strictObject({
      id,
      indices: z.array(z.int().nonnegative()).min(1).max(300),
      deliveredInvoices: z.array(z.int().nonnegative()).max(300).default([]),
      confirmed: z.literal(true),
    })
    .parse(req.body);
  const batch = batches.get(pick.id);
  if (!batch || batch.expires < Date.now() || batch.cutoff !== (await preferences()).cutoff)
    throw new LocalError('Preview expired. Select your files again.');
  if (syncing()) throw new LocalError('An import is already running.', 409);
  const deliveries = new Set(pick.deliveredInvoices);
  for (const i of deliveries) {
    const row = batch.entries[i];
    if (!pick.indices.includes(i) || !row?.invoice || row.duplicate)
      throw new LocalError('Select only new invoices with confirmed delivery.');
  }
  const entries = [...new Set(pick.indices)]
    .map((i) =>
      deliveries.has(i)
        ? { ...batch.entries[i]!, invoice: 'delivered' as const }
        : batch.entries[i],
    )
    .filter((e) => e !== undefined);
  if (!entries.length || entries.every((e) => e.duplicate))
    throw new LocalError('There are no new records in this selection.');
  batches.delete(pick.id);
  cancelling = false;
  const progress: SyncProgress = {
    id: pick.id,
    total: entries.length,
    state: 'running',
    imported: 0,
    updated: 0,
    failed: 0,
    skipped: 0,
    message: 'Importing local documents…',
  };
  active = progress;
  void processBatch({ ...batch, entries }, progress).catch(() => {
    progress.state = 'failed';
    progress.message = 'Processing stopped. Check local storage and history.';
  });
  res.status(202).json(progress);
});
imports.get('/sync', (_req, res) => {
  res.json(active);
});
imports.post('/sync/cancel', (req, res) => {
  if (active?.state !== 'running' || active.id !== id.parse(req.body.id))
    throw new LocalError('No matching import is running.');
  cancelling = true;
  res.json({ requested: true });
});
