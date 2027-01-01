import { sumPaise } from '@trackmyexpense/shared';
import type { Order, OrderItem, Payment, Shipment } from '../generated/prisma/client.js';

// The document total is a single fallback for an entire purchase, never an
// additional instalment alongside a separate bank or provider payment.
export const invoiceKey = 'invoice-total';
export const isInvoice = (p: Pick<Payment, 'source' | 'sourceKey'>) =>
  p.source === 'MERCHANT_RECEIPT' && p.sourceKey === invoiceKey;

export type InvoiceOrder = Order & {
  items: OrderItem[];
  shipments: Shipment[];
  payments: Payment[];
  refunds: unknown[];
};

export function paidByInvoice(order: InvoiceOrder) {
  return (
    order.payments.some((p) => isInvoice(p) && p.status === 'CONFIRMED') &&
    !order.payments.some((p) => !isInvoice(p) && p.status === 'CONFIRMED')
  );
}

// One confirmation covers the entire itemised document. Never use it to
// fill in a partial delivery, cancellation, split payment or refund.
export function invoiceLines(order: InvoiceOrder) {
  if (
    order.listedPaise == null ||
    order.sourceMerchandisePaise == null ||
    (order.sourceDeliveredPaise != null &&
      order.sourceDeliveredPaise !== order.sourceMerchandisePaise) ||
    order.confirmedPaidPaise != null ||
    order.refunds.length ||
    order.payments.some(
      (p) => !isInvoice(p) || p.status !== 'UNKNOWN' || p.amountPaise !== order.listedPaise,
    ) ||
    !['UNKNOWN', 'COMPLETED'].includes(order.status) ||
    !['UNKNOWN', 'DELIVERED'].includes(order.fulfilmentStatus) ||
    order.shipments.some((s) => s.status !== 'DELIVERED') ||
    !order.items.length ||
    order.items.some(
      (i) =>
        !i.packsOrdered ||
        i.isFlyer ||
        i.packsRefunded ||
        !['UNKNOWN', 'DELIVERED'].includes(i.fulfilmentStatus) ||
        (i.packsDelivered != null && i.packsDelivered !== i.packsOrdered) ||
        (i.deliveredLinePaise != null && i.deliveredLinePaise !== i.linePurchasePaise),
    )
  )
    return null;
  const total = sumPaise(order.items.map((i) => i.linePurchasePaise));
  if (total == null) return null;
  const difference = total - order.sourceMerchandisePaise;
  const tolerance = BigInt(order.items.length);
  if (difference < -tolerance || difference > tolerance) return null;
  return total;
}
