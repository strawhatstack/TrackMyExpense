import { reductionTypes, sumPaise, type Paise } from '@trackmyexpense/shared';
import { isInvoice } from './invoice.js';
import type {
  Order,
  OrderAdjustment,
  OrderItem,
  Payment,
  Refund,
  RewardTransaction,
  Shipment,
  ReconciliationStatus,
} from '../generated/prisma/client.js';

type Line = Pick<
  OrderItem,
  | 'id'
  | 'fulfilmentStatus'
  | 'isFlyer'
  | 'isFree'
  | 'packsOrdered'
  | 'packsDelivered'
  | 'linePurchasePaise'
  | 'deliveredLinePaise'
  | 'discountPaise'
> & { shipmentId?: string | null };
type Adjustment = Pick<
  OrderAdjustment,
  'orderItemId' | 'type' | 'amountPaise' | 'includedInMerchandise' | 'includedInOrderTotal'
>;
export type AccountingInput = Pick<
  Order,
  | 'status'
  | 'fulfilmentStatus'
  | 'listedPaise'
  | 'sourceMerchandisePaise'
  | 'sourceDeliveredPaise'
  | 'sourceDiscountsPaise'
  | 'sourceChargesPaise'
  | 'snapshotComplete'
> & {
  items: Line[];
  shipments?: Pick<Shipment, 'id' | 'status'>[];
  adjustments: Adjustment[];
  payments: Pick<
    Payment,
    'sourceKey' | 'status' | 'source' | 'amountPaise' | 'reconciliationStatus'
  >[];
  refunds: Pick<Refund, 'status' | 'expectedPaise' | 'confirmedPaise'>[];
  rewards: Pick<RewardTransaction, 'direction' | 'equivalentPaise'>[];
};

function excluded(status: Order['fulfilmentStatus']) {
  return status === 'CANCELLED' || status === 'OUT_OF_STOCK';
}

// Delivered quantities describe fulfilment. A refund alone says nothing about returns.
export function deliveredLine(line: Line, cancelled: boolean) {
  if (cancelled || line.isFlyer || excluded(line.fulfilmentStatus) || line.packsDelivered === 0) {
    return { packs: 0, amountPaise: 0n };
  }
  const full =
    line.fulfilmentStatus === 'DELIVERED' &&
    (line.packsDelivered === null ||
      line.packsOrdered === null ||
      line.packsOrdered === line.packsDelivered);
  const packs = line.packsDelivered ?? (full ? line.packsOrdered : null);
  const amountPaise = line.isFree
    ? 0n
    : (line.deliveredLinePaise ?? (full ? line.linePurchasePaise : null));
  return { packs, amountPaise };
}

// A browser import can have fully priced deliveries without a complete
// payment/refund ledger. Derive the amounts for display from the saved lines
// on each read. Never promote a fragment to a complete snapshot or payment.
export function reportingAmounts(
  order: Pick<AccountingInput, 'status' | 'fulfilmentStatus' | 'items' | 'shipments'> &
    Pick<Order, 'merchandiseSubtotalPaise' | 'deliveredMerchandisePaise'>,
) {
  const { merchandiseSubtotalPaise, deliveredMerchandisePaise } = order;
  if (order.status === 'CANCELLED' || excluded(order.fulfilmentStatus))
    return { merchandiseSubtotalPaise, deliveredMerchandisePaise: 0n };
  const stored = { merchandiseSubtotalPaise, deliveredMerchandisePaise };
  if (
    (deliveredMerchandisePaise != null && merchandiseSubtotalPaise != null) ||
    order.fulfilmentStatus !== 'DELIVERED' ||
    order.shipments?.some((s) => s.status !== 'DELIVERED')
  )
    return stored;
  const lines = order.items.filter((i) => !i.isFlyer);
  if (
    !lines.length ||
    lines.some(
      (i) =>
        i.fulfilmentStatus !== 'DELIVERED' ||
        i.packsDelivered === 0 ||
        (i.packsDelivered != null && i.packsOrdered != null && i.packsDelivered !== i.packsOrdered),
    )
  )
    return stored;
  return {
    merchandiseSubtotalPaise:
      merchandiseSubtotalPaise ?? sumPaise(lines.map((i) => (i.isFree ? 0n : i.linePurchasePaise))),
    deliveredMerchandisePaise:
      deliveredMerchandisePaise ?? sumPaise(lines.map((i) => deliveredLine(i, false).amountPaise)),
  };
}

function adjusted(
  base: Paise,
  adjustments: Adjustment[],
  flag: 'includedInMerchandise' | 'includedInOrderTotal',
) {
  return sumPaise([
    base,
    ...adjustments.map((a) => (a[flag] === true ? 0n : a[flag] === false ? a.amountPaise : null)),
  ]);
}

function isReduction(a: Adjustment) {
  return (
    reductionTypes.some((type) => type === a.type) ||
    (a.type === 'OTHER' && (a.amountPaise === null || a.amountPaise < 0n))
  );
}

function savings(adjustments: Adjustment[], items: Line[]) {
  const credits = adjustments.filter((a) => a.type !== 'REWARD_REDEMPTION' && isReduction(a));
  // Line discount fields are explanatory when the source also itemises the discount.
  const standalone = items.filter(
    (i) =>
      i.discountPaise !== null &&
      !credits.some(
        (a) => a.orderItemId === i.id || (a.orderItemId === null && a.type === 'MRP_DISCOUNT'),
      ),
  );
  return sumPaise([
    ...credits.map((a) => (a.amountPaise === null ? null : -a.amountPaise)),
    ...standalone.map((i) => i.discountPaise),
  ]);
}

export function calculateOrder(order: AccountingInput) {
  const { items, adjustments, payments, refunds, rewards, snapshotComplete: complete } = order;
  const differences: string[] = [];
  const compare = (label: string, a: Paise, b: Paise) => {
    if (a !== null && b !== null && a !== b) differences.push(label);
  };
  const cancelled = order.status === 'CANCELLED' || excluded(order.fulfilmentStatus);
  const lines = items.filter((i) => !i.isFlyer);
  const merchandise =
    complete && items.length
      ? sumPaise(lines.map((i) => (i.isFree ? 0n : i.linePurchasePaise)))
      : null;
  const cancelledShipments = new Set(
    order.shipments?.filter((s) => s.status === 'CANCELLED').map((s) => s.id),
  );
  const delivered = cancelled
    ? 0n
    : complete && items.length
      ? sumPaise(
          lines.map(
            (i) =>
              deliveredLine(i, i.shipmentId != null && cancelledShipments.has(i.shipmentId))
                .amountPaise,
          ),
        )
      : null;
  const discounts = complete ? savings(adjustments, lines) : null;
  const charges = complete
    ? sumPaise(
        adjustments
          .filter((a) => !isReduction(a) || (a.type === 'OTHER' && a.amountPaise === null))
          .map((a) => a.amountPaise),
      )
    : null;
  compare('MERCHANDISE', merchandise, order.sourceMerchandisePaise);
  compare('DELIVERED', delivered, order.sourceDeliveredPaise);
  compare('DISCOUNTS', discounts, order.sourceDiscountsPaise);
  compare('CHARGES', charges, order.sourceChargesPaise);

  const merchandiseSubtotalPaise = order.sourceMerchandisePaise ?? merchandise;
  const deliveredMerchandisePaise = delivered ?? order.sourceDeliveredPaise;
  const totalDiscountsPaise = order.sourceDiscountsPaise ?? discounts;
  const additionalChargesPaise = order.sourceChargesPaise ?? charges;

  const confirmed = payments.filter(
    (p) => p.status === 'CONFIRMED' && p.source !== 'UNKNOWN' && p.source !== 'MERCHANT_ORDER',
  );
  const direct = confirmed.filter((p) => !isInvoice(p));
  const effective = direct.length ? direct : confirmed;
  const confirmedPaidPaise = effective.length
    ? sumPaise(effective.map((p) => p.amountPaise))
    : null;
  if (direct.length)
    compare('INVOICE_PAYMENT', confirmed.find(isInvoice)?.amountPaise ?? null, confirmedPaidPaise);
  const outstanding = refunds.filter((r) => r.status !== 'COMPLETED' && r.status !== 'FAILED');
  const completed = refunds.filter((r) => r.status === 'COMPLETED');
  const expectedRefundPaise =
    outstanding.length || complete ? sumPaise(outstanding.map((r) => r.expectedPaise)) : null;
  const confirmedRefundedPaise =
    completed.length || (complete && !outstanding.length)
      ? sumPaise(completed.map((r) => r.confirmedPaise))
      : null;
  const netConfirmedCashOutflowPaise =
    confirmedPaidPaise === null || confirmedRefundedPaise === null
      ? null
      : confirmedPaidPaise - confirmedRefundedPaise;

  const redemptions = rewards.filter((r) => r.direction === 'REDEEMED');
  const appliedRewards = adjustments.filter((a) => a.type === 'REWARD_REDEMPTION');
  const ledgerSavings = redemptions.length
    ? sumPaise(redemptions.map((r) => r.equivalentPaise))
    : null;
  const explicitSavings = appliedRewards.length
    ? sumPaise(appliedRewards.map((a) => (a.amountPaise === null ? null : -a.amountPaise)))
    : null;
  compare('REWARD_VALUE', ledgerSavings, explicitSavings);
  const rewardRedeemedPaise =
    explicitSavings ??
    ledgerSavings ??
    (complete && !redemptions.length && !appliedRewards.length ? 0n : null);

  // Each basis starts from its own source total. Never apply a loyalty entry a second time.
  const canEstimate = complete && (!redemptions.length || appliedRewards.length > 0);
  const fromListed = canEstimate
    ? adjusted(order.listedPaise, adjustments, 'includedInOrderTotal')
    : null;
  const fromItems = canEstimate
    ? adjusted(merchandiseSubtotalPaise, adjustments, 'includedInMerchandise')
    : null;
  const potentialPaymentPaise = fromListed ?? fromItems;
  compare('LISTED_VS_ITEMS', fromListed, fromItems);
  compare('PAYMENT', potentialPaymentPaise, confirmedPaidPaise);
  if (payments.some((p) => p.reconciliationStatus === 'REVIEW')) differences.push('PAYMENT_REVIEW');
  if (netConfirmedCashOutflowPaise !== null && netConfirmedCashOutflowPaise < 0n)
    differences.push('EXCESS_REFUND');
  for (const r of completed) compare('REFUND_AMOUNT', r.expectedPaise, r.confirmedPaise);
  if (complete && merchandiseSubtotalPaise !== null && deliveredMerchandisePaise !== null) {
    const shortfall = merchandiseSubtotalPaise - deliveredMerchandisePaise;
    const explained = sumPaise(
      refunds
        .filter((r) => r.status !== 'FAILED')
        .map((r) => (r.status === 'COMPLETED' ? r.confirmedPaise : r.expectedPaise)),
    );
    if (
      shortfall < 0n ||
      (shortfall > 0n &&
        confirmedPaidPaise !== null &&
        explained !== null &&
        shortfall !== explained)
    )
      differences.push('DELIVERY_DIFFERENCE');
  }
  const reconciliationStatus: ReconciliationStatus = differences.length
    ? 'REVIEW'
    : complete &&
        potentialPaymentPaise !== null &&
        confirmedPaidPaise !== null &&
        netConfirmedCashOutflowPaise !== null &&
        !outstanding.length &&
        !payments.some((p) => p.status === 'UNKNOWN' || p.status === 'PENDING')
      ? 'MATCHED'
      : 'UNKNOWN';

  return {
    totals: {
      merchandiseSubtotalPaise,
      deliveredMerchandisePaise,
      totalDiscountsPaise,
      additionalChargesPaise,
      confirmedPaidPaise,
      expectedRefundPaise,
      confirmedRefundedPaise,
      reconciliationStatus,
    },
    originalValuePaise: order.listedPaise,
    rewardRedeemedPaise,
    potentialPaymentPaise,
    netConfirmedCashOutflowPaise,
    differences: [...new Set(differences)],
  };
}
