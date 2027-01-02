import { CUTOFF, ZONE, preferencesSchema, type Page } from '@trackmyexpense/shared';
import { z } from 'zod';
import { database as db } from '../database.js';
import type { Prisma } from '../generated/prisma/client.js';

export class LocalError extends Error {
  constructor(
    message: string,
    public status = 400,
  ) {
    super(message);
  }
}
export const id = z.string().regex(/^[a-zA-Z0-9_-]{1,90}$/);
const ist = new Intl.DateTimeFormat('en-CA', {
  timeZone: ZONE,
  year: 'numeric',
  month: '2-digit',
  day: '2-digit',
});
export function day(d: Date) {
  return ist.format(d);
}
export const dateAt = (date: string) => new Date(date + 'T00:00:00+05:30');
export const addDays = (d: Date, n: number) => new Date(d.getTime() + n * 86400000);
export const querySchema = z
  .object({
    from: z.iso.date().default(CUTOFF),
    to: z.iso.date().default(() => day(new Date())),
    merchant: id.optional(),
    q: z.string().trim().max(120).default(''),
    page: z.coerce.number().int().min(1).max(100000).default(1),
    limit: z.coerce.number().int().min(1).max(100).default(20),
    sort: z.enum(['latest', 'oldest', 'highest', 'lowest', 'name', 'frequency']).default('latest'),
    interval: z.enum(['daily', 'weekly', 'monthly']).default('daily'),
    category: id.optional(),
  })
  .refine(
    (q) =>
      q.from >= CUTOFF && q.from <= q.to && +dateAt(q.to) - +dateAt(q.from) <= 366 * 86400000 * 20,
    'Invalid reporting range',
  );
export type Filters = z.output<typeof querySchema>;
export function whereRange(query: Filters): Prisma.OrderWhereInput {
  return {
    placedAt: { gte: dateAt(query.from), lt: addDays(dateAt(query.to), 1) },
    merchant: query.merchant ? { code: query.merchant } : undefined,
  };
}
export function page<T>(all: T[], q: Pick<Filters, 'page' | 'limit'>): Page<T> {
  const start = (q.page - 1) * q.limit;
  return {
    rows: all.slice(start, start + q.limit),
    total: all.length,
    page: q.page,
    pages: Math.max(1, Math.ceil(all.length / q.limit)),
  };
}
export async function preferences() {
  const row = await db.appMetadata.findUnique({ where: { key: 'preferences' } });
  return preferencesSchema.parse(row ? JSON.parse(row.value) : {});
}
export const productIconPrefix = 'product-icon:';
export const categoryIconPrefix = 'category-icon:';
export async function workspace() {
  const [settings, icons, categories, merchants, latest] = await Promise.all([
    preferences(),
    db.appMetadata.findMany({
      where: {
        OR: [productIconPrefix, categoryIconPrefix].map((startsWith) => ({ key: { startsWith } })),
      },
      select: { key: true },
    }),
    db.category.findMany({ orderBy: [{ sortOrder: 'asc' }, { displayName: 'asc' }] }),
    db.merchant.findMany({ select: { id: true, code: true, displayName: true, enabled: true } }),
    db.syncRun.findFirst({
      where: {
        cancelled: false,
        status: 'COMPLETED',
        OR: [{ ordersImported: { gt: 0 } }, { ordersUpdated: { gt: 0 } }],
      },
      orderBy: { completedAt: 'desc' },
    }),
  ]);
  const keys = new Set(icons.map(({ key }) => key));
  return {
    preferences: settings,
    productIconIds: icons
      .filter(({ key }) => key.startsWith(productIconPrefix))
      .map(({ key }) => key.slice(productIconPrefix.length)),
    categories: categories.map((category) => ({
      ...category,
      hasImage: keys.has(categoryIconPrefix + category.id),
    })),
    merchants,
    lastSync: latest?.completedAt ?? null,
  };
}
