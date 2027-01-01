import {
  checkInt64,
  orderImportSchema,
  type ImportResult,
  type ParsedOrder,
} from '@trackmyexpense/shared';
import { database } from '../database.js';
import { calculateOrder } from '../domain/accounting.js';
import type { Merchant, OrderItem, Prisma, Shipment } from '../generated/prisma/client.js';
import { saveProduct } from './catalogue.js';
import {
  fill,
  ImportConflict,
  fulfilmentProgress,
  publicUrl,
  referencedId,
  resolveIdentity,
} from './identity.js';
import { saveLedger } from './ledger.js';
import { applyInvoice } from './invoices.js';
import { invoiceKey } from '../domain/invoice.js';

const children = {
  shipments: true,
  items: true,
  adjustments: true,
  payments: true,
  refunds: true,
  rewards: true,
} as const;
const fulfilmentStages = [
  'UNKNOWN',
  'PENDING',
  'PARTIAL',
  'DELIVERED',
  'OUT_OF_STOCK',
  'CANCELLED',
] as const;
type IdMap = Map<string | number, string>;

async function saveShipments(
  tx: Prisma.TransactionClient,
  orderId: string,
  input: ParsedOrder,
  existing: Shipment[],
) {
  const ids: IdMap = new Map(existing.map((s) => [s.sequence, s.id]));
  const seen = new Set<string>();
  for (const s of input.shipments ?? []) {
    const old = resolveIdentity(
      existing,
      s.externalShipmentId,
      (row) => row.externalShipmentId,
      (row) => row.sequence === s.sequence,
    );
    if (old && seen.has(old.id)) throw new ImportConflict('Duplicate shipment');
    const data = {
      externalShipmentId: fill(old?.externalShipmentId, s.externalShipmentId),
      status: fulfilmentProgress(
        old?.status,
        s.status,
        ['UNKNOWN', 'PENDING', 'IN_TRANSIT', 'PARTIAL', 'DELIVERED', 'CANCELLED'],
        input.snapshotComplete,
      ),
      deliveryType: fill(old?.deliveryType, s.deliveryType),
      deliveredAt: fill(old?.deliveredAt, s.deliveredAt),
    };
    const shipment = old
      ? await tx.shipment.update({ where: { id: old.id }, data })
      : await tx.shipment.create({ data: { ...data, orderId, sequence: s.sequence } });
    ids.set(s.sequence, shipment.id);
    seen.add(shipment.id);
  }
  return ids;
}

async function saveItems(
  tx: Prisma.TransactionClient,
  orderId: string,
  merchant: Merchant,
  input: ParsedOrder,
  existing: OrderItem[],
  shipmentIds: IdMap,
) {
  const ids: IdMap = new Map(existing.map((i) => [i.sourceKey, i.id]));
  const seen = new Set<string>();
  for (const i of input.items ?? []) {
    const old = resolveIdentity(
      existing,
      i.externalLineId,
      (row) => row.externalLineId,
      (row) => row.sourceKey === i.sourceKey,
    );
    if (old && seen.has(old.id)) throw new ImportConflict('Duplicate line');
    const shipmentId = referencedId(shipmentIds, i.shipmentSequence);
    if (old?.shipmentId && shipmentId && old.shipmentId !== shipmentId) {
      throw new ImportConflict('Line changed shipment');
    }
    const product = await saveProduct(tx, merchant, i.product, input.placedAt, old?.productId);
    const fulfilmentStatus = fulfilmentProgress(
      old?.fulfilmentStatus,
      i.fulfilmentStatus,
      fulfilmentStages,
      input.snapshotComplete,
    );
    if (old && (i.isFree || i.isFlyer) && (old.linePurchasePaise ?? 0n) > 0n) {
      throw new ImportConflict('Paid line marked free or non-merchandise');
    }
    const advanced = old && fulfilmentStatus !== old.fulfilmentStatus;
    const updateDelivery =
      advanced || (input.snapshotComplete && i.fulfilmentStatus === fulfilmentStatus);
    const data = {
      shipmentId: fill(old?.shipmentId, shipmentId),
      externalLineId: fill(old?.externalLineId, i.externalLineId),
      productName: old?.productName ?? i.productName ?? i.product.originalName,
      packText: old?.packText ?? i.packText ?? i.product.packText ?? null,
      quantityText: fill(old?.quantityText, i.quantityText),
      packsOrdered: fill(old?.packsOrdered, i.packsOrdered),
      packsDelivered: updateDelivery
        ? fill(i.packsDelivered, old?.packsDelivered)
        : fill(old?.packsDelivered, i.packsDelivered),
      packsRefunded:
        i.packsRefunded == null
          ? (old?.packsRefunded ?? null)
          : Math.max(old?.packsRefunded ?? 0, i.packsRefunded),
      unitMrpPaise: fill(old?.unitMrpPaise, i.unitMrpPaise),
      lineMrpPaise: fill(old?.lineMrpPaise, i.lineMrpPaise),
      unitPricePaise: fill(old?.unitPricePaise, i.unitPricePaise),
      linePurchasePaise: fill(old?.linePurchasePaise, i.linePurchasePaise),
      deliveredLinePaise: updateDelivery
        ? fill(i.deliveredLinePaise, old?.deliveredLinePaise)
        : fill(old?.deliveredLinePaise, i.deliveredLinePaise),
      discountPaise: fill(old?.discountPaise, i.discountPaise),
      fulfilmentStatus,
      isPromotional: old?.isPromotional || i.isPromotional === true,
      isFree: old?.isFree || i.isFree === true,
      isFlyer: old?.isFlyer || i.isFlyer === true,
    };
    const item = old
      ? await tx.orderItem.update({ where: { id: old.id }, data })
      : await tx.orderItem.create({
          data: {
            ...data,
            orderId,
            merchantId: merchant.id,
            sourceKey: i.sourceKey,
            productId: product.id,
          },
        });
    ids.set(i.sourceKey, item.id);
    seen.add(item.id);
  }
  return ids;
}

export async function importOrder(
  payload: unknown,
  receipt?: string,
  invoice?: 'saved' | 'delivered',
): Promise<ImportResult> {
  const input = orderImportSchema.parse(payload);
  if (input.payments?.some((p) => p.sourceKey === invoiceKey))
    throw new ImportConflict('Reserved invoice evidence');
  return database.$transaction(
    async (tx) => {
      const merchant = await tx.merchant.findUniqueOrThrow({
        where: { code: input.merchantCode, enabled: true },
      });
      const identity = { merchantId: merchant.id, externalOrderId: input.externalOrderId };
      const previous = await tx.order.findUnique({
        where: { merchantId_externalOrderId: identity },
        include: children,
      });
      if (previous) {
        if (
          invoice &&
          previous.items.length &&
          (previous.items.length !== input.items?.length ||
            previous.items.some(
              (row) =>
                !input.items?.some(
                  (item) =>
                    row.sourceKey === item.sourceKey &&
                    row.packsOrdered === item.packsOrdered &&
                    row.linePurchasePaise === item.linePurchasePaise,
                ),
            ))
        )
          throw new ImportConflict('Invoice items differ from existing order');
        if (
          previous.listedPaise != null &&
          input.listedPaise != null &&
          previous.listedPaise !== input.listedPaise
        )
          throw new ImportConflict('Conflicting listed total');
        // Two export formats may describe the same purchase using unrelated line keys.
        // A full replacement of all identities is unsafe to append to historical lines.
        if (
          previous.items.length &&
          input.items?.length &&
          !input.items.some((i) =>
            previous.items.some(
              (row) =>
                row.sourceKey === i.sourceKey ||
                (i.externalLineId && row.externalLineId === i.externalLineId),
            ),
          ) &&
          (input.snapshotComplete ||
            previous.snapshotComplete ||
            input.items.some((i) =>
              previous.items.some((row) => row.productName === i.product.originalName),
            ))
        )
          throw new ImportConflict('Incompatible line identifiers');
      }
      const externalReference = fill(previous?.externalReference, input.externalReference);
      const data = {
        externalReference,
        sourceUrl: fill(
          previous?.sourceUrl,
          publicUrl(input.sourceUrl, merchant.websiteUrl, [
            input.externalOrderId,
            externalReference,
          ]),
        ),
        status: fulfilmentProgress(
          previous?.status,
          input.status,
          ['UNKNOWN', 'PLACED', 'CONFIRMED', 'IN_PROGRESS', 'COMPLETED', 'CANCELLED'],
          input.snapshotComplete,
        ),
        fulfilmentStatus: fulfilmentProgress(
          previous?.fulfilmentStatus,
          input.fulfilmentStatus,
          fulfilmentStages,
          input.snapshotComplete,
        ),
        listedPaise: fill(previous?.listedPaise, input.listedPaise),
        sourceMerchandisePaise: fill(
          previous?.sourceMerchandisePaise,
          input.sourceMerchandisePaise,
        ),
        sourceDeliveredPaise: input.snapshotComplete
          ? fill(input.sourceDeliveredPaise, previous?.sourceDeliveredPaise)
          : fill(previous?.sourceDeliveredPaise, input.sourceDeliveredPaise),
        sourceDiscountsPaise: fill(previous?.sourceDiscountsPaise, input.sourceDiscountsPaise),
        sourceChargesPaise: fill(previous?.sourceChargesPaise, input.sourceChargesPaise),
        lastSyncedAt: new Date(),
      };
      const order = previous
        ? await tx.order.update({ where: { id: previous.id }, data })
        : await tx.order.create({
            data: {
              ...identity,
              ...data,
              placedAt: input.placedAt,
              sourceTimezone: input.sourceTimezone,
              currency: input.currency,
            },
          });
      const shipments = await saveShipments(tx, order.id, input, previous?.shipments ?? []);
      const items = await saveItems(
        tx,
        order.id,
        merchant,
        input,
        previous?.items ?? [],
        shipments,
      );
      await saveLedger(tx, order.id, merchant.id, input, previous, items);

      // Recalculate from the durable union, never from a page fragment or previous roll-ups.
      const saved = await tx.order.findUniqueOrThrow({
        where: { id: order.id },
        include: children,
      });
      await applyInvoice(tx, saved, invoice);
      const keys = Object.keys(children) as (keyof typeof children)[];
      const omitted =
        input.snapshotComplete && keys.some((k) => saved[k].length !== input[k]?.length);
      const grew = keys.some((k) => saved[k].length > (previous?.[k].length ?? 0));
      const snapshotComplete = input.snapshotComplete
        ? !omitted
        : !!previous?.snapshotComplete && !grew;
      const { totals, differences } = calculateOrder({ ...saved, snapshotComplete });
      if (omitted) differences.push('MISSING_PREVIOUS_RECORDS');
      if (previous && !snapshotComplete) {
        // Partial extracts cannot invalidate previously established totals.
        for (const key of [
          'merchandiseSubtotalPaise',
          'deliveredMerchandisePaise',
          'totalDiscountsPaise',
          'additionalChargesPaise',
        ] as const) {
          totals[key] ??= previous[key];
        }
        if (!input.refunds?.length) {
          totals.expectedRefundPaise ??= previous.expectedRefundPaise;
          totals.confirmedRefundedPaise ??= previous.confirmedRefundedPaise;
        }
      }
      if (
        differences.length ||
        (!snapshotComplete && previous?.reconciliationStatus === 'REVIEW')
      ) {
        totals.reconciliationStatus = 'REVIEW';
      }
      for (const amount of Object.values(totals))
        if (typeof amount === 'bigint') checkInt64(amount);
      await tx.order.update({ where: { id: order.id }, data: { ...totals, snapshotComplete } });
      if (receipt) await tx.importReceipt.create({ data: { digest: receipt, orderId: order.id } });
      return {
        orderId: order.id,
        created: !previous,
        reconciliationStatus: totals.reconciliationStatus,
        differences,
      };
    },
    { timeout: 30_000 },
  );
}

export async function readOrder(merchantCode: string, externalOrderId: string) {
  return database.order.findFirst({
    where: { merchant: { code: merchantCode }, externalOrderId },
    include: children,
  });
}
