import { Router } from 'express';
import { z } from 'zod';
import {
  categoryInputSchema,
  iconImageSchema,
  preferencesSchema,
  PRODUCT_ICON_PREFIX,
  PRODUCT_ICON_SIZE,
  productIconSchema,
  productIconSettingSchema,
  paiseSchema,
  unverifiedOrder,
} from '@trackmyexpense/shared';
import { database as db } from '../database.js';
import { OrderStatus, FulfilmentStatus, RefundStatus } from '../generated/prisma/enums.js';
import type { Prisma } from '../generated/prisma/client.js';
import {
  dashboard,
  periodOrders,
  purchases,
  productDetail,
  rank,
  orderInclude,
  card,
  detail,
  productCard,
} from '../services/analytics.js';
import {
  correctProduct,
  installed,
  mergeCategories,
  queue,
  queueStats,
} from '../services/classify.js';
import {
  workspace,
  categoryIconPrefix,
  productIconPrefix,
  id,
  whereRange,
  querySchema,
  page,
  LocalError,
} from './common.js';
import { adapters } from '../imports/adapter.js';
import { invoiceReview, confirmInvoice } from '../persistence/invoices.js';
import { ImportConflict } from '../persistence/identity.js';
import type { InvoiceOrder } from '../domain/invoice.js';

const legacyInvoice = (order: InvoiceOrder, code: string) =>
  adapters[code]?.legacyInvoice?.(order) ?? false;

export const ledger = Router();
ledger.get('/settings', async (_req, res) => {
  res.json(await workspace());
});
ledger.patch('/settings', async (req, res) => {
  const input = preferencesSchema.partial().parse(req.body);
  await db
    .$transaction(async (tx) => {
      const row = await tx.appMetadata.findUnique({ where: { key: 'preferences' } });
      const next = preferencesSchema.parse({
        ...preferencesSchema.parse(row ? JSON.parse(row.value) : {}),
        ...Object.fromEntries(
          Object.keys(req.body).map((k) => [k, input[k as keyof typeof input]]),
        ),
      });
      const value = JSON.stringify(next);
      await tx.appMetadata.upsert({
        where: { key: 'preferences' },
        create: { key: 'preferences', value },
        update: { value },
      });
      return next;
    })
    .then((next) => res.json(next));
});
ledger.get(['/dashboard', '/analytics'], async (req, res) => {
  res.json(await dashboard(querySchema.parse(req.query)));
});
ledger.get('/orders', async (req, res) => {
  const q = querySchema.parse(req.query);
  const { status, refund, min, max } = z
    .object({
      status: z
        .union([z.enum(OrderStatus), z.enum(FulfilmentStatus), z.literal('ARRIVED')])
        .optional(),
      refund: z.union([z.enum(RefundStatus), z.literal('PENDING')]).optional(),
      min: paiseSchema.optional(),
      max: paiseSchema.optional(),
    })
    .parse(req.query);
  const where: Prisma.OrderWhereInput = {
    ...whereRange(q),
    ...(q.q
      ? {
          OR: [
            { externalOrderId: { contains: q.q } },
            { items: { some: { productName: { contains: q.q } } } },
          ],
        }
      : {}),
    // Apply visibility before counting and paginating, including product searches.
    ...(status === 'UNKNOWN' ? unverifiedOrder : { NOT: unverifiedOrder }),
    ...(status === 'ARRIVED'
      ? {
          AND: [
            { status: { not: 'CANCELLED' } },
            { fulfilmentStatus: { notIn: ['OUT_OF_STOCK', 'CANCELLED'] } },
            {
              OR: [
                { fulfilmentStatus: { in: ['PARTIAL', 'DELIVERED'] } },
                {
                  items: {
                    some: {
                      OR: [{ packsDelivered: { gt: 0 } }, { fulfilmentStatus: 'DELIVERED' }],
                    },
                  },
                },
              ],
            },
          ],
        }
      : status === 'CANCELLED'
        ? { AND: [{ OR: [{ status: 'CANCELLED' }, { fulfilmentStatus: 'CANCELLED' }] }] }
        : !status || status === 'UNKNOWN'
          ? {}
          : status in OrderStatus
            ? { status: status as OrderStatus }
            : { fulfilmentStatus: status as FulfilmentStatus }),
    ...(min != null || max != null ? { listedPaise: { gte: min, lte: max } } : {}),
    ...(refund
      ? {
          refunds: {
            some: { status: refund === 'PENDING' ? { notIn: ['COMPLETED', 'FAILED'] } : refund },
          },
        }
      : {}),
  };
  const [total, rows] = await Promise.all([
    db.order.count({ where }),
    db.order.findMany({
      where,
      include: orderInclude,
      orderBy:
        q.sort === 'lowest' || q.sort === 'highest'
          ? { listedPaise: q.sort === 'highest' ? 'desc' : 'asc' }
          : { placedAt: q.sort === 'oldest' ? 'asc' : 'desc' },
      take: q.limit,
      skip: (q.page - 1) * q.limit,
    }),
  ]);
  res.json({
    total,
    rows: rows.map(card),
    page: q.page,
    pages: Math.max(1, Math.ceil(total / q.limit)),
  });
});
ledger.get('/orders/:id', async (req, res) => {
  const o = await db.order.findUniqueOrThrow({
    where: { id: id.parse(req.params.id) },
    include: { ...orderInclude, _count: { select: { receipts: true } } },
  });
  res.json({ ...detail(o), invoiceReview: invoiceReview(o, legacyInvoice) });
});
ledger.post('/orders/:id/confirm-invoice', async (req, res) => {
  const { version } = z
    .strictObject({
      version: z.iso.datetime(),
      delivered: z.literal(true),
      acceptInvoicePayment: z.literal(true),
    })
    .parse(req.body);
  try {
    await confirmInvoice(id.parse(req.params.id), version, legacyInvoice);
    res.json({ saved: true });
  } catch (error) {
    if (error instanceof ImportConflict)
      throw new LocalError(
        'The invoice has changed or is no longer eligible. Refresh Orders and review it again.',
        409,
      );
    throw error;
  }
});
// The browser rasterises uploads. Accept only bounded, square PNG thumbnails.
function validThumbnail(icon: string) {
  if (!icon.startsWith(PRODUCT_ICON_PREFIX)) return true;
  const bytes = Buffer.from(icon.slice(PRODUCT_ICON_PREFIX.length), 'base64');
  return (
    bytes.length > 45 &&
    bytes.subarray(0, 16).toString('hex') === '89504e470d0a1a0a0000000d49484452' &&
    bytes.readUInt32BE(16) === PRODUCT_ICON_SIZE &&
    bytes.readUInt32BE(20) === PRODUCT_ICON_SIZE &&
    bytes.subarray(-12).toString('hex') === '0000000049454e44ae426082'
  );
}
async function readIcon(key: string, schema: z.ZodType<string>) {
  const row = await db.appMetadata.findUnique({ where: { key } });
  const icon = schema.refine(validThumbnail).safeParse(row?.value);
  return { icon: icon.success ? icon.data : null };
}
async function storeIcon(
  tx: Pick<Prisma.TransactionClient, 'appMetadata'>,
  key: string,
  icon: string | null | undefined,
) {
  if (icon === undefined) return;
  if (icon !== null && !validThumbnail(icon)) throw new LocalError('Invalid icon image.', 400);
  if (icon === null) await tx.appMetadata.deleteMany({ where: { key } });
  else
    await tx.appMetadata.upsert({
      where: { key },
      create: { key, value: icon },
      update: { value: icon },
    });
}
ledger.get('/categories/:id/icon', async (req, res) => {
  res.json(await readIcon(categoryIconPrefix + id.parse(req.params.id), iconImageSchema));
});
ledger.get('/products/:id/icon', async (req, res) => {
  res.json(await readIcon(productIconPrefix + id.parse(req.params.id), productIconSchema));
});
ledger.patch('/products/:id/icon', async (req, res) => {
  const productId = id.parse(req.params.id);
  const { icon } = productIconSettingSchema.parse(req.body);
  // Keep the family prefix from the product detail route, even for a single member.
  if (productId.startsWith('family-')) {
    await db.productFamily.findUniqueOrThrow({
      where: { id: productId.slice('family-'.length) },
      select: { id: true },
    });
  } else {
    await db.product.findUniqueOrThrow({ where: { id: productId }, select: { id: true } });
  }
  await storeIcon(db, productIconPrefix + productId, icon);
  res.json({ icon });
});
ledger.get(['/products', '/product-families'], async (req, res) => {
  const q = querySchema.parse(req.query),
    families = req.path === '/product-families';
  const lines = purchases(await periodOrders(q));
  const found = rank(lines, families ? 'family' : 'product').filter(
    (r) =>
      r.name.toLowerCase().includes(q.q.toLowerCase()) &&
      (!q.category || q.category === r.categoryId),
  );
  if (q.sort === 'frequency') found.sort((a, b) => b.orders - a.orders);
  if (q.sort === 'name') found.sort((a, b) => a.name.localeCompare(b.name));
  res.json(page(found, q));
});
ledger.get(['/products/:id', '/product-families/:id'], async (req, res) => {
  const q = querySchema.parse(req.query),
    key = id.parse(req.params.id);
  const family = req.path.startsWith('/product-families/') || key.startsWith('family-');
  const product = family ? { familyId: key.replace(/^family-/, '') } : { id: key };
  const orders = await db.order.findMany({
    where: { ...whereRange(q), items: { some: { product } } },
    include: orderInclude,
    orderBy: { placedAt: 'desc' },
  });
  res.json(
    productDetail(purchases(orders), product.familyId ? 'family-' + product.familyId : key, q),
  );
});
ledger.get('/categories', async (req, res) => {
  const q = querySchema.parse(req.query),
    rows = rank(purchases(await periodOrders(q)), 'category');
  const cats = await db.category.findMany({
    where: { active: true },
    orderBy: { sortOrder: 'asc' },
  });
  for (const c of [
    ...cats,
    { id: 'unclassified', displayName: 'Unclassified', colour: '#94a3b8' },
  ]) {
    if (!rows.some((r) => r.id === c.id))
      rows.push({
        id: c.id,
        categoryId: c.id,
        name: c.displayName,
        colour: c.colour,
        orders: 0,
        amount: 0n,
        share: 0,
      });
  }
  res.json(rows);
});
ledger.get('/categories/:id', async (req, res) => {
  const q = querySchema.parse(req.query),
    category = id.parse(req.params.id);
  const lines = purchases(await periodOrders(q)).filter((i) => i.categoryId === category);
  const amounts = new Map(rank(lines, 'product').map((r) => [r.id, r.amount]));
  const where: Prisma.ProductWhereInput = {
    ...(category === 'unclassified'
      ? { currentClassification: null }
      : { currentClassification: { categoryId: category } }),
    ...(q.merchant ? { merchant: { code: q.merchant } } : {}),
    originalName: { contains: q.q },
  };
  const [total, products] = await Promise.all([
    db.product.count({ where }),
    db.product.findMany({
      where,
      include: {
        currentClassification: { include: { category: true } },
        family: true,
        brand: true,
      },
      orderBy: { normalisedName: 'asc' },
      take: q.limit,
      skip: (q.page - 1) * q.limit,
    }),
  ]);
  res.json({
    families: rank(lines, 'family'),
    products: {
      total,
      page: q.page,
      pages: Math.max(1, Math.ceil(total / q.limit)),
      rows: products.map((p) => ({
        ...productCard(p),
        amount: amounts.has(p.id) ? amounts.get(p.id) : 0n,
      })),
    },
  });
});
ledger.post('/categories', async (req, res) => {
  const { image, ...data } = categoryInputSchema.parse(req.body);
  if (await db.category.findFirst({ where: { displayName: data.displayName } }))
    throw new LocalError('That category name already exists.');
  res.json(
    await db.$transaction(async (tx) => {
      const category = await tx.category.create({
        data: {
          ...data,
          code: 'custom-' + crypto.randomUUID(),
          sortOrder: ((await tx.category.count()) + 1) * 10,
        },
      });
      await storeIcon(tx, categoryIconPrefix + category.id, image);
      return category;
    }),
  );
});
ledger.patch('/categories/:id', async (req, res) => {
  const key = id.parse(req.params.id),
    { image, ...data } = categoryInputSchema.parse(req.body);
  if (await db.category.findFirst({ where: { displayName: data.displayName, id: { not: key } } }))
    throw new LocalError('That category name already exists.');
  res.json(
    await db.$transaction(async (tx) => {
      const category = await tx.category.update({ where: { id: key, active: true }, data });
      await storeIcon(tx, categoryIconPrefix + key, image);
      return category;
    }),
  );
});
ledger.post('/categories/:id/archive', async (req, res) => {
  const categoryId = id.parse(req.params.id);
  const result = await db.category.updateMany({
    where: {
      id: categoryId,
      children: { none: {} },
      families: { none: {} },
      classifications: { none: {} },
    },
    data: { active: false },
  });
  if (!result.count)
    throw new LocalError('This category has history or linked families. Merge it instead.');
  res.json(result);
});
ledger.post('/categories/:id/merge', async (req, res) => {
  await mergeCategories(id.parse(req.params.id), id.parse(req.body.target));
  res.json({ merged: true });
});
ledger.get('/classifications', async (_req, res) => {
  res.json(await queueStats());
});
ledger.get('/classifications/models', async (_req, res) => {
  res.json(await installed());
});
ledger.post('/classifications', async (req, res) => {
  await correctProduct(req.body);
  res.json({ saved: true });
});
ledger.post('/classifications/queue', async (req, res) => {
  const { mode, ids } = z
    .strictObject({
      mode: z.enum(['pending', 'retry', 'eligible', 'selected']),
      ids: z.array(id).max(200).optional(),
    })
    .parse(req.body);
  res.json(await queue(mode, ids));
});
ledger.get(['/refunds', '/rewards'], async (req, res) => {
  const q = querySchema.parse(req.query),
    where = { order: whereRange(q) },
    params = {
      where,
      skip: (q.page - 1) * q.limit,
      take: q.limit,
      orderBy: { createdAt: 'desc' } as const,
    };
  const [total, rows] =
    req.path === '/refunds'
      ? await Promise.all([db.refund.count({ where }), db.refund.findMany(params)])
      : await Promise.all([
          db.rewardTransaction.count({ where }),
          db.rewardTransaction.findMany(params),
        ]);
  res.json({ total, page: q.page, pages: Math.max(1, Math.ceil(total / q.limit)), rows });
});
ledger.get('/sync/history', async (req, res) => {
  const q = querySchema.parse(req.query);
  const [total, rows] = await Promise.all([
    db.syncRun.count(),
    db.syncRun.findMany({
      orderBy: { startedAt: 'desc' },
      include: { issues: { take: 50 } },
      skip: (q.page - 1) * q.limit,
      take: q.limit,
    }),
  ]);
  res.json({ total, page: q.page, pages: Math.max(1, Math.ceil(total / q.limit)), rows });
});
