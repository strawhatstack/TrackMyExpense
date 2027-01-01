import type { ParsedOrder } from '@trackmyexpense/shared';
import type {
  OrderAdjustment,
  Payment,
  Prisma,
  Refund,
  RewardTransaction,
} from '../generated/prisma/client.js';
import { fill, ImportConflict, progress, referencedId, resolveIdentity } from './identity.js';

interface PreviousLedger {
  adjustments: OrderAdjustment[];
  payments: Payment[];
  refunds: Refund[];
  rewards: RewardTransaction[];
}

export async function saveLedger(
  tx: Prisma.TransactionClient,
  orderId: string,
  merchantId: string,
  input: ParsedOrder,
  previous: PreviousLedger | null,
  itemIds: Map<string | number, string>,
) {
  const seen = new Set<string>();
  const claim = (id: string | undefined) => {
    if (!id) return;
    if (seen.has(id)) throw new ImportConflict('Several records resolve to the same entry');
    seen.add(id);
  };
  const itemReference = (old: string | null | undefined, key: string | null | undefined) => {
    const id = referencedId(itemIds, key);
    if (id && old && id !== old) throw new ImportConflict('Financial entry changed line');
    return fill(old, id);
  };
  for (const a of input.adjustments ?? []) {
    const old = previous?.adjustments.find((row) => row.sourceKey === a.sourceKey);
    if (old && old.type !== a.type) throw new ImportConflict('Adjustment type changed');
    const data = {
      orderItemId: itemReference(old?.orderItemId, a.itemKey),
      description: fill(old?.description, a.description),
      amountPaise: fill(old?.amountPaise, a.amountPaise),
      includedInMerchandise: fill(old?.includedInMerchandise, a.includedInMerchandise),
      includedInOrderTotal: fill(old?.includedInOrderTotal, a.includedInOrderTotal),
    };
    if (old) await tx.orderAdjustment.update({ where: { id: old.id }, data });
    else
      await tx.orderAdjustment.create({
        data: { ...data, orderId, type: a.type, sourceKey: a.sourceKey },
      });
  }

  for (const p of input.payments ?? []) {
    const old = resolveIdentity(
      previous?.payments ?? [],
      p.externalPaymentId,
      (row) => row.externalPaymentId,
      (row) => row.sourceKey === p.sourceKey,
    );
    claim(old?.id);
    const confirmed = old?.status === 'CONFIRMED';
    if (confirmed && p.status === 'CONFIRMED' && old.amountPaise !== p.amountPaise) {
      throw new ImportConflict('Conflicting confirmed payment');
    }
    const status = progress(old?.status, p.status, [
      'UNKNOWN',
      'PENDING',
      'FAILED',
      'CANCELLED',
      'CONFIRMED',
    ]);
    const data = {
      externalPaymentId: fill(old?.externalPaymentId, p.externalPaymentId),
      provider: fill(old?.provider, p.provider),
      method: old && old.method !== 'UNKNOWN' ? old.method : p.method,
      amountPaise: p.status === 'CONFIRMED' ? p.amountPaise : fill(old?.amountPaise, p.amountPaise),
      paidAt:
        !confirmed && p.status === 'CONFIRMED'
          ? (p.paidAt ?? old?.paidAt)
          : fill(old?.paidAt, p.paidAt),
      source:
        !old ||
        old.source === 'UNKNOWN' ||
        (!confirmed && status === p.status && p.source !== 'UNKNOWN')
          ? p.source
          : old.source,
      status,
      reconciliationStatus:
        old && old.reconciliationStatus !== 'UNKNOWN'
          ? old.reconciliationStatus
          : p.reconciliationStatus,
    };
    if (old) await tx.payment.update({ where: { id: old.id }, data });
    else
      await tx.payment.create({
        data: { ...data, orderId, sourceKey: p.sourceKey, currency: p.currency },
      });
  }

  for (const r of input.refunds ?? []) {
    const old = resolveIdentity(
      previous?.refunds ?? [],
      r.externalRefundId,
      (row) => row.externalRefundId,
      (row) => row.sourceKey === r.sourceKey,
    );
    claim(old?.id);
    if (
      old?.confirmedPaise != null &&
      r.confirmedPaise != null &&
      old.confirmedPaise !== r.confirmedPaise
    ) {
      throw new ImportConflict('Conflicting confirmed refund');
    }
    const status = progress(old?.status, r.status, [
      'UNKNOWN',
      'EXPECTED',
      'INITIATED',
      'PROCESSING',
      'FAILED',
      'COMPLETED',
    ]);
    const data = {
      externalRefundId: fill(old?.externalRefundId, r.externalRefundId),
      orderItemId: itemReference(old?.orderItemId, r.itemKey),
      reason: fill(old?.reason, r.reason),
      expectedPaise: fill(old?.expectedPaise, r.expectedPaise),
      confirmedPaise: fill(old?.confirmedPaise, r.confirmedPaise),
      initiatedAt: fill(old?.initiatedAt, r.initiatedAt),
      completedAt: fill(old?.completedAt, r.completedAt),
      status,
      source:
        !old ||
        old.source === 'UNKNOWN' ||
        (old.status !== 'COMPLETED' && status === r.status && r.source !== 'UNKNOWN')
          ? r.source
          : old.source,
    };
    if (old) await tx.refund.update({ where: { id: old.id }, data });
    else await tx.refund.create({ data: { ...data, orderId, sourceKey: r.sourceKey } });
  }

  for (const reward of input.rewards ?? []) {
    const old = previous?.rewards.find((row) => row.sourceKey === reward.sourceKey);
    if (
      old &&
      (old.direction !== reward.direction ||
        old.type !== reward.type ||
        old.quantityMicros !== reward.quantityMicros)
    )
      throw new ImportConflict('Reward identity changed');
    const data = {
      equivalentPaise: fill(old?.equivalentPaise, reward.equivalentPaise),
      transactedAt: fill(old?.transactedAt, reward.transactedAt),
    };
    if (old) await tx.rewardTransaction.update({ where: { id: old.id }, data });
    else await tx.rewardTransaction.create({ data: { ...reward, ...data, orderId, merchantId } });
  }
}
