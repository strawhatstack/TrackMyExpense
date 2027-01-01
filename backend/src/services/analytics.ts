import {
  CUTOFF,
  hasKnownOrderStatus,
  sumPaise,
  normalisePack,
  quantityForPacks,
  formatQuantity,
  type Paise,
  type OrderDetail,
  type Quantity,
} from '@trackmyexpense/shared';
import { database as db } from '../database.js';
import type { Prisma } from '../generated/prisma/client.js';
import { deliveredLine, calculateOrder, reportingAmounts } from '../domain/accounting.js';
import { isInvoice, paidByInvoice } from '../domain/invoice.js';
import { day, addDays, dateAt, whereRange, page, type Filters, LocalError } from '../api/common.js';

const productInclude = {
  brand: true,
  family: true,
  currentClassification: { include: { category: true } },
} as const;
export const orderInclude = {
  items: { include: { product: { include: productInclude } }, orderBy: { createdAt: 'asc' } },
  merchant: { select: { code: true, displayName: true, id: true, enabled: true } },
  shipments: { orderBy: { sequence: 'asc' } },
  adjustments: true,
  payments: true,
  refunds: true,
  rewards: true,
} as const satisfies Prisma.OrderInclude;
type Order = Prisma.OrderGetPayload<{ include: typeof orderInclude }>;
type Product = Order['items'][number]['product'];
export const cancelled = (order: Order) =>
  order.status === 'CANCELLED' || ['CANCELLED', 'OUT_OF_STOCK'].includes(order.fulfilmentStatus);
const hasDelivery = (o: Order) =>
  !cancelled(o) &&
  (['PARTIAL', 'DELIVERED'].includes(o.fulfilmentStatus) ||
    o.items.some((i) => (i.packsDelivered ?? 0) > 0 || i.fulfilmentStatus === 'DELIVERED'));
export const pendingRefund = (s: string) => !['COMPLETED', 'FAILED'].includes(s);
function forReporting(o: Order) {
  const amounts = reportingAmounts(o);
  let reviewReason: OrderDetail['reviewReason'] = null;
  if (o.reconciliationStatus === 'REVIEW') reviewReason = 'reconciliation';
  else if (amounts.deliveredMerchandisePaise == null)
    reviewReason = hasDelivery(o) ? 'amount' : 'delivery';
  return { ...o, ...amounts, reviewReason };
}

export function card(o: Order) {
  return {
    id: o.id,
    externalOrderId: o.externalOrderId,
    placedAt: o.placedAt,
    merchant: o.merchant.displayName,
    status: o.status,
    fulfilmentStatus: o.fulfilmentStatus,
    listedPaise: o.listedPaise,
    paidByInvoice: paidByInvoice(o),
    deliveredMerchandisePaise: reportingAmounts(o).deliveredMerchandisePaise,
    expectedRefundPaise: o.expectedRefundPaise,
    reconciliationStatus: o.reconciliationStatus,
    previews: o.items.slice(0, 4).map((i) => ({ productId: i.productId, name: i.productName })),
    pending: o.refunds.some((r) => pendingRefund(r.status)),
  };
}
export function productCard(p: Product) {
  const c = p.currentClassification;
  return {
    id: p.id,
    name: p.originalName,
    family: p.family?.displayName ?? null,
    categoryId: c?.categoryId ?? 'unclassified',
    brand: p.brand?.displayName ?? null,
    manual: c?.manualOverride ?? false,
    variant: c?.variant ?? p.variant,
    type: c?.productType ?? null,
    promotional: c?.promotional ?? p.isPromotional,
  };
}
export function net(o: Order) {
  return o.confirmedPaidPaise == null || o.confirmedRefundedPaise == null
    ? null
    : o.confirmedPaidPaise - o.confirmedRefundedPaise;
}
export function detail(o: Order) {
  const { differences, rewardRedeemedPaise } = calculateOrder(o);
  return {
    ...forReporting(o),
    paidByInvoice: paidByInvoice(o),
    payments: o.payments.filter((p) => !isInvoice(p) || paidByInvoice(o)),
    items: o.items.map(({ product, ...i }) => ({ ...i, brand: product.brand?.displayName })),
    differences,
    net: net(o),
    redeemed: rewardRedeemedPaise,
  };
}

export function group<T>(list: T[], key: (v: T) => string) {
  const map = new Map<string, T[]>();
  for (const row of list) {
    const k = key(row);
    const values = map.get(k);
    if (values) values.push(row);
    else map.set(k, [row]);
  }
  return [...map.entries()];
}
// Period views show the known portion and report missing values separately.
// A period containing only unknown amounts is still unknown.
export function knownTotal(values: Paise[]) {
  const known = values.filter((v) => v != null);
  return values.length && !known.length ? null : sumPaise(known);
}
const divide = (n: bigint, d: bigint) => (n + d / 2n) / d;
const scale = (q: Quantity) => (q.dimension === 'COUNT' ? 1000000n : 1000000000n);
export const stdUnit = (q: Quantity) =>
  q.dimension === 'COUNT' ? 'pc' : q.dimension === 'WEIGHT' ? 'kg' : 'L';
export function purchases(orders: Order[]) {
  return orders.flatMap((o) => {
    if (cancelled(o)) return [];
    const omitted = new Set(o.shipments.filter((s) => s.status === 'CANCELLED').map((s) => s.id));
    return o.items.flatMap((i) => {
      const { packs, amountPaise: amount } = deliveredLine(
        i,
        !!i.shipmentId && omitted.has(i.shipmentId),
      );
      if (
        packs === 0 ||
        i.isFlyer ||
        (packs == null && i.deliveredLinePaise == null && i.fulfilmentStatus !== 'DELIVERED')
      )
        return [];
      const p = i.product,
        cat = p.currentClassification?.category;
      const pack = i.packText ?? p.packText;
      const q = quantityForPacks(pack ? normalisePack(pack).quantity : null, packs);
      return [
        {
          id: i.id,
          orderId: o.id,
          productId: p.id,
          name: i.productName,
          pack,
          packs,
          amount,
          date: o.placedAt,
          brand: p.brand?.displayName ?? null,
          familyId: p.familyId,
          family: p.family?.displayName ?? null,
          categoryId: cat?.id ?? 'unclassified',
          category: cat?.displayName ?? 'Unclassified',
          colour: cat?.colour ?? '#94a3b8',
          quantity: q ? formatQuantity(q) : null,
          unit: q ? stdUnit(q) : null,
          micros: q?.micros ?? null,
          unitPrice: q?.micros && amount != null ? divide(amount * scale(q), q.micros) : null,
          link: o.sourceUrl,
          product: productCard(p),
        },
      ];
    });
  });
}
export type Sale = ReturnType<typeof purchases>[number];
export function byAmount(a: { amount: Paise }, b: { amount: Paise }) {
  const x = a.amount ?? -1n,
    y = b.amount ?? -1n;
  return x === y ? 0 : x > y ? -1 : 1;
}
const countOrders = (rows: Sale[]) => new Set(rows.map((r) => r.orderId)).size;
export function rank(lines: Sale[], mode: 'category' | 'family' | 'product') {
  const total = sumPaise(lines.map((i) => i.amount));
  return group(lines, (i) =>
    mode === 'category'
      ? i.categoryId
      : mode === 'family' && i.familyId
        ? 'family-' + i.familyId
        : i.productId,
  )
    .map(([id, rows]) => {
      const first = rows[0]!,
        amount = sumPaise(rows.map((i) => i.amount));
      return {
        id,
        ...(mode !== 'category' && rows.every((i) => i.productId === first.productId)
          ? { iconProductId: first.productId }
          : {}),
        name:
          mode === 'category'
            ? first.category
            : mode === 'family'
              ? (first.family ?? first.name)
              : first.name,
        orders: countOrders(rows),
        categoryId: first.categoryId,
        colour: first.colour,
        amount,
        share: total && amount != null ? Number(divide(amount * 1000n, total)) / 10 : null,
      };
    })
    .sort(byAmount);
}
export async function periodOrders(q: Filters) {
  const orders = await db.order.findMany({
    where: whereRange(q),
    orderBy: { placedAt: 'desc' },
    include: orderInclude,
  });
  return orders.map(forReporting);
}
export function rewardSummary(orders: Order[]) {
  return group(
    orders.flatMap((o) => o.rewards),
    (r) => r.type + ' ' + r.direction.toLowerCase(),
  ).map(([name, entries]) => {
    const micros = entries.reduce((a, r) => a + r.quantityMicros, 0n);
    return (
      formatQuantity({ micros, unit: 'PCS', dimension: 'COUNT' }).replace(' pcs', '') + ' ' + name
    );
  });
}
function bucket(date: Date, interval: Filters['interval']) {
  if (interval === 'monthly') return day(date).slice(0, 7);
  if (interval === 'weekly')
    return day(addDays(date, -((new Date(+date + 19800000).getUTCDay() + 6) % 7)));
  return day(date);
}
export async function dashboard(q: Filters) {
  const orders = await periodOrders(q),
    visible = orders.filter(hasKnownOrderStatus),
    merchandise = orders.filter((o) => !cancelled(o));
  const delivered = merchandise.filter(hasDelivery);
  const review = visible.filter((o) => o.reviewReason != null);
  const spending = (o: Order) => o.deliveredMerchandisePaise;
  const spent = knownTotal(merchandise.map(spending));
  const pricedDeliveries = delivered.filter((o) => spending(o) != null);
  const start = dateAt(q.from),
    monthStart = dateAt(q.from.slice(0, 7) + '-01');
  const previousEnd = day(addDays(monthStart, -1)),
    previousStart = previousEnd.slice(0, 7) + '-01';
  const previous =
    previousStart < CUTOFF
      ? []
      : await db.order.findMany({
          where: {
            ...whereRange({ ...q, from: previousStart, to: previousEnd }),
            status: { not: 'CANCELLED' },
            fulfilmentStatus: { notIn: ['OUT_OF_STOCK', 'CANCELLED'] },
          },
          select: {
            status: true,
            fulfilmentStatus: true,
            deliveredMerchandisePaise: true,
            merchandiseSubtotalPaise: true,
            items: true,
            shipments: { select: { id: true, status: true } },
          },
        });
  const lines = purchases(orders),
    pending = orders.flatMap((o) => o.refunds).filter((r) => pendingRefund(r.status));
  const data = new Map(
    group(merchandise, (o) => bucket(o.placedAt, q.interval)).map(([label, rows]) => [
      label,
      { amount: knownTotal(rows.map(spending)), orders: rows.length },
    ]),
  );
  const interval = +dateAt(q.to) - +start;
  if (interval <= 366 * 86400000)
    for (let t = start; t <= dateAt(q.to); t = addDays(t, 1)) {
      const label = bucket(t, q.interval);
      if (!data.has(label))
        data.set(label, { amount: q.interval === 'monthly' ? null : 0n, orders: 0 });
    }
  return {
    spent,
    paid: knownTotal(orders.map((o) => o.confirmedPaidPaise)),
    awaitingDelivery: review.filter((o) => o.reviewReason === 'delivery').length,
    missingAmounts: review.filter((o) => o.reviewReason === 'amount').length,
    firstReviewId: review[0]?.id ?? null,
    delivered: delivered.length,
    average:
      pricedDeliveries.length && spent != null
        ? divide(sumPaise(pricedDeliveries.map(spending))!, BigInt(pricedDeliveries.length))
        : null,
    orderCount: visible.length,
    previous: previous.length
      ? knownTotal(previous.map((o) => reportingAmounts(o).deliveredMerchandisePaise))
      : null,
    cash: sumPaise(orders.map(net)),
    discounts: sumPaise(merchandise.map((o) => o.totalDiscountsPaise)),
    charges: sumPaise(orders.map((o) => o.additionalChargesPaise)),
    products: new Set(lines.map((i) => i.productId)).size,
    rewards: rewardSummary(orders),
    pendingCount: pending.length,
    pending: pending.length
      ? sumPaise(pending.map((r) => r.expectedPaise))
      : sumPaise(orders.map((o) => o.expectedRefundPaise)),
    unresolved: review.length,
    series: [...data.entries()]
      .sort(([a], [b]) => a.localeCompare(b))
      .map(([label, point]) => ({ label, ...point })),
    categories: rank(lines, 'category'),
    recent: visible.slice(0, 4).map(card),
    frequent: rank(lines, 'product')
      .sort((a, b) => b.orders - a.orders)
      .slice(0, 4),
  };
}
export function unitMetrics(lines: Sale[]) {
  return group(
    lines.filter((i) => i.unit && i.micros),
    (i) => i.unit!,
  ).map(([unit, rows]) => {
    const quantity = rows.reduce((v, r) => v + r.micros!, 0n);
    const eligible = rows.filter((i) => i.amount !== null);
    const denom = eligible.reduce((v, r) => v + r.micros!, 0n);
    const rate = unit === 'pc' ? 1000000n : 1000000000n;
    const money = sumPaise(eligible.map((i) => i.amount))!;
    const prices = eligible.map((i) => i.unitPrice!);
    const base =
      unit === 'pc'
        ? ({ dimension: 'COUNT', unit: 'PCS' } as const)
        : unit === 'kg'
          ? ({ dimension: 'WEIGHT', unit: 'G' } as const)
          : ({ dimension: 'VOLUME', unit: 'ML' } as const);
    return {
      unit,
      quantity: formatQuantity({ ...base, micros: quantity }),
      average: denom ? divide(money * rate, denom) : null,
      min: prices.length ? prices.reduce((a, b) => (a < b ? a : b)) : null,
      max: prices.length ? prices.reduce((a, b) => (a > b ? a : b)) : null,
      prices: eligible.map((i) => ({ label: day(i.date), amount: i.unitPrice })).reverse(),
      quantities: group(rows, (i) => day(i.date))
        .map(([label, items]) => ({ label, amount: items.reduce((v, i) => v + i.micros!, 0n) }))
        .reverse(),
    };
  });
}
export function productDetail(lines: Sale[], id: string, q: Filters) {
  const rows = lines.filter((i) => i.productId === id || 'family-' + i.familyId === id);
  const recent = rows.at(0),
    first = rows.at(-1);
  if (!recent || !first) throw new LocalError('No purchases for this selection.', 404);
  const n = countOrders(rows);
  return {
    name: id.startsWith('family-') ? recent.family : recent.name,
    categoryId: recent.categoryId,
    orders: n,
    amount: sumPaise(rows.map((i) => i.amount)),
    brands: new Set(rows.map((i) => i.brand).filter(Boolean)).size,
    frequency:
      n < 2
        ? 'One purchase'
        : ((+recent.date - +first.date) / 86400000 / (n - 1)).toFixed(1) + ' days apart',
    first: first.date,
    last: recent.date,
    units: unitMetrics(rows),
    unknown: rows.filter((i) => i.micros == null || i.amount == null).length,
    monthly: group(rows, (i) => day(i.date).slice(0, 7))
      .map(([label, items]) => ({ label, amount: sumPaise(items.map((i) => i.amount)) }))
      .reverse(),
    products: [...new Map(rows.map((i) => [i.productId, i.product])).values()].slice(0, 100),
    history: page(rows, q),
  };
}
