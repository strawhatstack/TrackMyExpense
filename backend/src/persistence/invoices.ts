import type { Prisma } from '../generated/prisma/client.js';
import { database } from '../database.js';
import { calculateOrder } from '../domain/accounting.js';
import { invoiceKey, invoiceLines, isInvoice, type InvoiceOrder } from '../domain/invoice.js';
import { ImportConflict } from './identity.js';

type Tx = Prisma.TransactionClient;
type ReviewOrder = InvoiceOrder & { merchant: { code: string }; _count: { receipts: number } };
type Recognise = (order: InvoiceOrder, code: string) => boolean;

export function invoiceReview(order: ReviewOrder, recognise: Recognise) {
  if (
    !order._count.receipts ||
    (!order.payments.some(isInvoice) && !recognise(order, order.merchant.code))
  )
    return null;
  const total = invoiceLines(order);
  if (total == null) return null;
  return { version: order.updatedAt.toISOString(), lineTotal: String(total) };
}

// A reviewed invoice is retained as unconfirmed evidence until all items have
// been delivered. Reuse the same payment key when later evidence arrives.
export async function applyInvoice(tx: Tx, order: InvoiceOrder, mode?: 'saved' | 'delivered') {
  const evidence = order.payments.find(isInvoice);
  if (!mode && !evidence) return;
  if (invoiceLines(order) == null) {
    if (mode === 'delivered') throw new ImportConflict('Invoice no longer eligible');
    return;
  }
  const delivered =
    mode === 'delivered' ||
    (order.fulfilmentStatus === 'DELIVERED' &&
      order.items.every((i) => i.fulfilmentStatus === 'DELIVERED'));
  if (!delivered && evidence) return;
  const status = delivered ? 'CONFIRMED' : 'UNKNOWN';
  const payment = evidence
    ? await tx.payment.update({ where: { id: evidence.id }, data: { status } })
    : await tx.payment.create({
        data: {
          orderId: order.id,
          sourceKey: invoiceKey,
          source: 'MERCHANT_RECEIPT',
          amountPaise: order.listedPaise,
          status,
        },
      });
  order.payments = [payment];
  if (!delivered) return;
  if (mode === 'delivered') {
    // All counts and prices come from existing lines. No manual expense values.
    for (const item of order.items) {
      const data = {
        fulfilmentStatus: 'DELIVERED' as const,
        packsDelivered: item.packsOrdered,
        deliveredLinePaise: item.linePurchasePaise,
      };
      await tx.orderItem.update({ where: { id: item.id }, data });
      Object.assign(item, data);
    }
  }
  const data = {
    status: 'COMPLETED' as const,
    fulfilmentStatus: 'DELIVERED' as const,
    sourceDeliveredPaise: order.sourceDeliveredPaise ?? order.sourceMerchandisePaise,
  };
  await tx.order.update({ where: { id: order.id }, data });
  Object.assign(order, data);
}

export async function confirmInvoice(id: string, version: string, recognise: Recognise) {
  return database.$transaction(
    async (tx) => {
      const order = await tx.order.findUniqueOrThrow({
        where: { id },
        include: {
          items: true,
          shipments: true,
          payments: true,
          refunds: true,
          adjustments: true,
          rewards: true,
          merchant: { select: { code: true } },
          _count: { select: { receipts: true } },
        },
      });
      if (invoiceReview(order, recognise)?.version !== version)
        throw new ImportConflict('Review the current invoice');
      await applyInvoice(tx, order, 'delivered');
      const { totals } = calculateOrder(order);
      await tx.order.update({
        where: { id },
        data: {
          deliveredMerchandisePaise: totals.deliveredMerchandisePaise,
          confirmedPaidPaise: totals.confirmedPaidPaise,
          reconciliationStatus:
            order.reconciliationStatus === 'REVIEW' ? 'REVIEW' : totals.reconciliationStatus,
        },
      });
    },
    { timeout: 30000 },
  );
}
