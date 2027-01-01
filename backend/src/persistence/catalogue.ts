import { normalisePack, type ProductImport } from '@trackmyexpense/shared';
import { z } from 'zod';
import { database } from '../database.js';
import type { Merchant, Prisma } from '../generated/prisma/client.js';
import { fill, ImportConflict, normaliseIdentity, publicUrl, resolveIdentity } from './identity.js';

export function productFallbackKey(input: ProductImport): string {
  // JSON boundaries prevent concatenation collisions. Keep pack presentation significant.
  return JSON.stringify(
    [input.originalName, input.brand, input.variant, input.packText]
      .map((part) => (part ? normaliseIdentity(part) : null))
      .concat(input.identityHint ?? null),
  );
}

export async function saveProduct(
  tx: Prisma.TransactionClient,
  merchant: Merchant,
  input: ProductImport,
  seenAt: Date,
  previousProductId?: string,
) {
  const merchantId = merchant.id;
  const fallbackKey = productFallbackKey(input);
  const candidates = await tx.product.findMany({
    where: {
      merchantId,
      OR: [
        { fallbackKey },
        ...(input.externalProductId ? [{ externalProductId: input.externalProductId }] : []),
        ...(previousProductId ? [{ id: previousProductId }] : []),
      ],
    },
  });
  const existing = resolveIdentity(
    candidates,
    input.externalProductId,
    (row) => row.externalProductId,
    (row) => row.fallbackKey === fallbackKey || row.id === previousProductId,
  );

  if (existing) {
    const changed = (old: string | null, next: string | null | undefined) =>
      old && next && normaliseIdentity(old) !== normaliseIdentity(next);
    if (
      changed(existing.packText, input.packText) ||
      changed(existing.variant, input.variant) ||
      (existing.normalisedName !== normaliseIdentity(input.originalName) &&
        (!input.externalProductId || existing.externalProductId !== input.externalProductId))
    ) {
      throw new ImportConflict('Product identity changed');
    }
  }
  let brandId = existing?.brandId ?? null;
  if (!existing?.currentClassificationId && !brandId && input.brand) {
    const normalisedName = normaliseIdentity(input.brand);
    const brand = await tx.brand.upsert({
      where: { normalisedName },
      create: { normalisedName, displayName: input.brand },
      update: {},
    });
    brandId = brand.id;
  }
  const packText = fill(existing?.packText, input.packText);
  const quantity = packText && normalisePack(packText).quantity;
  const allowed = [
    input.externalProductId,
    normaliseIdentity(input.originalName).replace(/[^a-z0-9]+/g, '-'),
  ];
  const data = {
    externalProductId: fill(existing?.externalProductId, input.externalProductId),
    brandId,
    variant: fill(existing?.variant, input.variant),
    packText,
    packQuantityMicros: quantity ? quantity.micros : null,
    unit: quantity ? quantity.unit : null,
    dimension: quantity ? quantity.dimension : null,
    imageUrl: publicUrl(input.imageUrl, merchant.websiteUrl, allowed) ?? existing?.imageUrl ?? null,
    productUrl:
      publicUrl(input.productUrl, merchant.websiteUrl, allowed) ?? existing?.productUrl ?? null,
    isPromotional: existing?.isPromotional || input.isPromotional === true,
    firstSeenAt: existing && existing.firstSeenAt < seenAt ? existing.firstSeenAt : seenAt,
    lastSeenAt: existing && existing.lastSeenAt > seenAt ? existing.lastSeenAt : seenAt,
  };
  if (existing) return tx.product.update({ where: { id: existing.id }, data });
  return tx.product.create({
    data: {
      ...data,
      merchantId,
      fallbackKey,
      originalName: input.originalName,
      normalisedName: normaliseIdentity(input.originalName),
    },
  });
}

const classificationSchema = z
  .strictObject({
    productId: z.string().min(1),
    categoryId: z.string().min(1),
    familyId: z.string().nullish(),
    brandId: z.string().nullish(),
    source: z.enum(['AI', 'MANUAL']),
    modelName: z
      .string()
      .regex(/^[a-z0-9._:-]{1,80}$/i)
      .nullish(),
    variant: z.string().max(100).nullish(),
    productType: z.string().max(100).nullish(),
    promotional: z.boolean().nullish(),
    confidence: z.number().min(0).max(1).nullish(),
    classifiedAt: z.date().optional(),
  })
  .refine(
    (c) => c.source === 'AI' || (c.modelName == null && c.confidence == null),
    'Invalid manual metadata',
  );

export async function recordClassification(input: z.input<typeof classificationSchema>) {
  return database.$transaction((tx) => storeAssignment(tx, input));
}
export async function storeAssignment(
  tx: Prisma.TransactionClient,
  input: z.input<typeof classificationSchema>,
) {
  const assignment = classificationSchema.parse(input);
  const product = await tx.product.findUniqueOrThrow({
    where: { id: assignment.productId },
    include: { currentClassification: true },
  });
  const current = product.currentClassification;
  const manualOverride = assignment.source === 'MANUAL';
  const classifiedAt = assignment.classifiedAt ?? new Date();
  const brandId = assignment.brandId === undefined ? product.brandId : assignment.brandId;
  const row = await tx.productClassification.create({
    data: {
      ...assignment,
      brandId,
      classifiedAt,
      manualOverride,
    },
  });
  const active =
    !current ||
    (manualOverride && !current.manualOverride) ||
    (manualOverride === current.manualOverride && classifiedAt >= current.classifiedAt);
  if (active) {
    await tx.product.update({
      where: { id: product.id },
      data: {
        currentClassificationId: row.id,
        familyId: row.familyId,
        brandId: row.brandId,
      },
    });
  }
  return { id: row.id, active };
}
