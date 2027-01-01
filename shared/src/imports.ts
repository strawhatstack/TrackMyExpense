import { z } from 'zod';
import { MAX_INT64 } from './money.js';

// Only structured evidence belongs in an import. Avoid unfiltered page, address or receipt text.
const text = z
  .string()
  .trim()
  .min(1)
  .max(300)
  .refine(
    (s) =>
      !/[\p{Cc}@]|:\/\/|(?:\d[ -]*){12,19}|\b(?:bearer|otp|password|authorization|account number)\b|\b(?:cookie|token)\s*[:=]/iu.test(
        s,
      ),
    'Unsafe text',
  );
const key = z
  .string()
  .trim()
  .regex(/^[\w.-][\w.:-]{0,159}$/)
  .refine((s) => !/^(?:bearer|password|token|cookie|otp)[:.]/i.test(s), 'Unsafe key');
const paymentKey = key.refine(
  (s) => !/(?:\d[.-]?){12,19}/.test(s),
  'Use an opaque, non-account reference',
);
const instant = z.iso.datetime({ offset: true }).transform((s) => new Date(s));
const count = z.int().nonnegative().max(2147483647);
const sequence = count.positive();
const link = z.url({ protocol: /^https$/ }).max(2048);
const currency = z.literal('INR').default('INR');

export const integerString = z
  .string()
  .max(20)
  .regex(/^(?:0|-?[1-9]\d*)$/)
  .pipe(
    z.coerce
      .bigint<string>()
      .min(-MAX_INT64 - 1n)
      .max(MAX_INT64),
  );
export const paiseSchema = integerString.refine((v) => v >= 0n, 'Negative amount');
const amount = paiseSchema.nullish();

const fulfilment = z.enum([
  'UNKNOWN',
  'PENDING',
  'PARTIAL',
  'DELIVERED',
  'OUT_OF_STOCK',
  'CANCELLED',
]);
const source = z.enum([
  'UNKNOWN',
  'MERCHANT_ORDER',
  'MERCHANT_RECEIPT',
  'PAYMENT_PROVIDER',
  'BANK_STATEMENT',
]);
const reconciliation = z.enum(['UNKNOWN', 'REVIEW', 'MATCHED']);

export const productImportSchema = z
  .strictObject({
    externalProductId: key.nullish(),
    identityHint: key.nullish(),
    originalName: text,
    brand: text.nullish(),
    variant: text.nullish(),
    packText: text.nullish(),
    productUrl: link.nullish(),
    imageUrl: link.nullish(),
    isPromotional: z.boolean().optional(),
  })
  .refine(
    (p) => p.externalProductId || p.identityHint || p.packText,
    'A product needs a pack, stable discriminator or ID',
  );

export const shipmentImportSchema = z.strictObject({
  sequence,
  externalShipmentId: key.nullish(),
  status: z
    .enum(['UNKNOWN', 'PENDING', 'IN_TRANSIT', 'DELIVERED', 'PARTIAL', 'CANCELLED'])
    .optional(),
  deliveryType: text.nullish(),
  deliveredAt: instant.nullish(),
});

export const itemImportSchema = z
  .strictObject({
    sourceKey: key,
    externalLineId: key.nullish(),
    shipmentSequence: sequence.nullish(),
    product: productImportSchema,
    productName: text.optional(),
    packText: text.nullish(),
    quantityText: text.nullish(),
    packsOrdered: count.nullish(),
    packsDelivered: count.nullish(),
    packsRefunded: count.nullish(),
    unitMrpPaise: amount,
    lineMrpPaise: amount,
    unitPricePaise: amount,
    linePurchasePaise: amount,
    deliveredLinePaise: amount,
    discountPaise: amount,
    fulfilmentStatus: fulfilment.optional(),
    isPromotional: z.boolean().optional(),
    isFree: z.boolean().optional(),
    isFlyer: z.boolean().optional(),
  })
  .refine(
    (i) =>
      i.packsOrdered == null ||
      ((i.packsDelivered ?? 0) <= i.packsOrdered && (i.packsRefunded ?? 0) <= i.packsOrdered),
    'Invalid pack counts',
  )
  .refine(
    (i) => !i.isFree || ((i.linePurchasePaise ?? 0n) === 0n && (i.deliveredLinePaise ?? 0n) === 0n),
    'Free merchandise cannot have a positive purchase amount',
  );

export const reductionTypes = [
  'MRP_DISCOUNT',
  'COUPON_DISCOUNT',
  'REWARD_REDEMPTION',
  'DELIVERY_FEE_WAIVER',
  'HANDLING_FEE_WAIVER',
] as const;
export const adjustmentImportSchema = z
  .strictObject({
    sourceKey: key,
    itemKey: key.nullish(),
    type: z.enum([
      ...reductionTypes,
      'DELIVERY_FEE',
      'HANDLING_FEE',
      'PLATFORM_FEE',
      'SMALL_ORDER_FEE',
      'RAIN_FEE',
      'TAX',
      'PACKAGING_FEE',
      'CONVENIENCE_FEE',
      'OTHER',
    ]),
    description: text.nullish(),
    amountPaise: integerString.nullish(),
    includedInMerchandise: z.boolean().nullish(),
    includedInOrderTotal: z.boolean().nullish(),
  })
  .refine(
    (a) =>
      a.amountPaise == null ||
      a.type === 'OTHER' ||
      (reductionTypes.some((t) => t === a.type) ? a.amountPaise <= 0n : a.amountPaise >= 0n),
    'Wrong adjustment sign',
  );

export const paymentImportSchema = z
  .strictObject({
    sourceKey: paymentKey,
    externalPaymentId: paymentKey.nullish(),
    provider: z
      .string()
      .regex(/^[A-Za-z][A-Za-z ._-]{0,48}$/)
      .nullish(),
    method: z.enum(['UNKNOWN', 'UPI', 'CARD', 'CASH', 'WALLET', 'NET_BANKING', 'OTHER']).optional(),
    amountPaise: amount,
    currency,
    paidAt: instant.nullish(),
    status: z.enum(['UNKNOWN', 'PENDING', 'CONFIRMED', 'FAILED', 'CANCELLED']),
    source,
    reconciliationStatus: reconciliation.optional(),
  })
  .refine(
    (p) =>
      p.status !== 'CONFIRMED' ||
      (p.amountPaise != null && p.source !== 'UNKNOWN' && p.source !== 'MERCHANT_ORDER'),
    'A confirmed payment requires a reliable source and amount',
  );

export const refundImportSchema = z
  .strictObject({
    sourceKey: paymentKey,
    itemKey: key.nullish(),
    externalRefundId: paymentKey.nullish(),
    expectedPaise: amount,
    confirmedPaise: amount,
    status: z.enum(['EXPECTED', 'INITIATED', 'PROCESSING', 'COMPLETED', 'FAILED', 'UNKNOWN']),
    reason: text.nullish(),
    initiatedAt: instant.nullish(),
    completedAt: instant.nullish(),
    source,
  })
  .refine(
    (r) =>
      r.status === 'COMPLETED'
        ? r.source !== 'UNKNOWN'
        : r.confirmedPaise == null && r.completedAt == null,
    'Invalid refund evidence',
  );

export const rewardImportSchema = z.strictObject({
  sourceKey: key,
  type: key,
  direction: z.enum(['EARNED', 'REDEEMED']),
  quantityMicros: integerString.refine((v) => v > 0n),
  equivalentPaise: amount,
  transactedAt: instant.nullish(),
});

const timezone = z
  .string()
  .max(80)
  .refine((value) => {
    try {
      new Intl.DateTimeFormat('en', { timeZone: value });
      return true;
    } catch {
      return false;
    }
  }, 'Invalid time zone');

function unique(values: Array<string | number | null | undefined>) {
  const keys = values.filter((v) => v != null);
  return keys.length === new Set(keys).size;
}

export const orderImportSchema = z
  .strictObject({
    merchantCode: key,
    externalOrderId: key,
    externalReference: key.nullish(),
    sourceUrl: link.nullish(),
    placedAt: instant,
    sourceTimezone: timezone,
    status: z
      .enum(['UNKNOWN', 'PLACED', 'CONFIRMED', 'IN_PROGRESS', 'COMPLETED', 'CANCELLED'])
      .optional(),
    fulfilmentStatus: fulfilment.optional(),
    currency,
    listedPaise: amount,
    sourceMerchandisePaise: amount,
    sourceDeliveredPaise: amount,
    sourceDiscountsPaise: amount,
    sourceChargesPaise: amount,
    snapshotComplete: z.boolean().default(false),
    shipments: z.array(shipmentImportSchema).optional(),
    items: z.array(itemImportSchema).optional(),
    adjustments: z.array(adjustmentImportSchema).optional(),
    payments: z.array(paymentImportSchema).optional(),
    refunds: z.array(refundImportSchema).optional(),
    rewards: z.array(rewardImportSchema).optional(),
  })
  .superRefine((order, ctx) => {
    const collections = [
      order.items,
      order.adjustments,
      order.payments,
      order.refunds,
      order.rewards,
    ];
    if (order.snapshotComplete && (!order.shipments || collections.some((rows) => !rows))) {
      ctx.addIssue({ code: 'custom', message: 'Complete snapshots require all six collections' });
    }
    if (
      collections.some((rows) => rows && !unique(rows.map((row) => row.sourceKey))) ||
      !unique((order.shipments ?? []).map((s) => s.sequence)) ||
      !unique((order.shipments ?? []).map((s) => s.externalShipmentId)) ||
      !unique((order.items ?? []).map((i) => i.externalLineId)) ||
      !unique((order.payments ?? []).map((p) => p.externalPaymentId)) ||
      !unique((order.refunds ?? []).map((r) => r.externalRefundId))
    ) {
      ctx.addIssue({ code: 'custom', message: 'Duplicate identity in snapshot' });
    }
    if (order.snapshotComplete) {
      const sequences = new Set(order.shipments?.map((s) => s.sequence));
      const keys = new Set(order.items?.map((i) => i.sourceKey));
      if (
        order.items?.some(
          (i) => i.shipmentSequence != null && !sequences.has(i.shipmentSequence),
        ) ||
        [...(order.adjustments ?? []), ...(order.refunds ?? [])].some(
          (i) => i.itemKey && !keys.has(i.itemKey),
        )
      ) {
        ctx.addIssue({ code: 'custom', message: 'Missing parent in complete snapshot' });
      }
    }
  });

export type OrderImport = z.input<typeof orderImportSchema>;
export type ParsedOrder = z.output<typeof orderImportSchema>;
export type ProductImport = z.output<typeof productImportSchema>;
export type ItemImport = z.output<typeof itemImportSchema>;
export type ImportResult = {
  orderId: string;
  created: boolean;
  reconciliationStatus: z.infer<typeof reconciliation>;
  differences: string[];
};

// Use stable occurrence numbers within a source, never the visible position on a partial page.
export function occurrenceKey(scope: string, occurrence: number): string {
  return key.parse(`${key.parse(scope)}:${sequence.parse(occurrence)}`);
}
