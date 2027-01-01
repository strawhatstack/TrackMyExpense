import { CUTOFF } from '@trackmyexpense/shared';
import { z } from 'zod';
import { database } from '../database.js';
import type { IssueSeverity, IssueType } from '../generated/prisma/client.js';

// Never accept exception text, HTML, URLs or account details as issue descriptions.
const descriptions = {
  INCOMPLETE_SNAPSHOT: 'Source data is incomplete. Existing records were retained.',
  IDENTITY_CONFLICT: 'Source identifiers disagree. Review the affected record.',
  INVALID_SOURCE: 'Source data could not be validated.',
  RECONCILIATION: 'Reported and calculated amounts differ.',
  PERSISTENCE_ERROR: 'The database operation could not be completed.',
  SOURCE_UNAVAILABLE: 'The source was unavailable.',
} satisfies Record<IssueType, string>;

export async function startSync(merchantCode: string, requestedCutoff: string) {
  const cutoff = z.iso
    .date()
    .refine((date) => date >= CUTOFF)
    .parse(requestedCutoff);
  const merchant = await database.merchant.findUniqueOrThrow({
    where: { code: merchantCode, enabled: true },
  });
  return database.syncRun.create({ data: { merchantId: merchant.id, requestedCutoff: cutoff } });
}

export async function recordIssue(
  syncRunId: string,
  type: IssueType,
  severity: IssueSeverity,
  orderId?: string,
) {
  const { merchantId } = await database.syncRun.findUniqueOrThrow({ where: { id: syncRunId } });
  return database.syncIssue.create({
    data: {
      merchantId,
      syncRunId,
      type,
      severity,
      orderId,
      description: descriptions[type],
    },
  });
}

export function resolveIssue(id: string) {
  return database.syncIssue.updateMany({
    where: { id, resolution: 'OPEN' },
    data: { resolution: 'RESOLVED', resolvedAt: new Date() },
  });
}

const count = z.int().nonnegative().max(2147483647);
const summary = z
  .strictObject({
    status: z.enum(['COMPLETED', 'PARTIAL', 'FAILED']),
    ordersDiscovered: count,
    ordersImported: count,
    ordersUpdated: count,
    ordersSkipped: count,
    ordersFailed: count,
    productsDiscovered: count,
    productsAwaitingClassification: count,
    errorType: z.enum(Object.keys(descriptions) as IssueType[]).optional(),
  })
  .refine(
    (s) =>
      s.ordersImported + s.ordersUpdated + s.ordersSkipped + s.ordersFailed <= s.ordersDiscovered,
    'Order counts exceed discovered orders',
  );

export function finishSync(id: string, result: z.input<typeof summary>) {
  const { errorType, ...counts } = summary.parse(result);
  return database.syncRun.update({
    where: { id, status: 'RUNNING' },
    data: {
      ...counts,
      completedAt: new Date(),
      errorSummary: errorType ? descriptions[errorType] : null,
    },
  });
}
