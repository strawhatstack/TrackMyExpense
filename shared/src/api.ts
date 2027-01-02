import { z } from 'zod';

export const CUTOFF = '2026-07-01';
export const ZONE = 'Asia/Kolkata';
export const PRODUCT_ICON_SIZE = 128;
export const PRODUCT_ICON_PREFIX = 'data:image/png;base64,';
export const productEmojiSchema = z
  .string()
  .trim()
  .max(48)
  .regex(new RegExp('^(?:\\p{RGI_Emoji}|\\p{Extended_Pictographic})$', 'v'));
export const iconImageSchema = z
  .string()
  .min(100)
  .max(96000)
  .startsWith(PRODUCT_ICON_PREFIX)
  .refine((value) => z.base64().safeParse(value.slice(PRODUCT_ICON_PREFIX.length)).success);
export const productIconSchema = z.union([productEmojiSchema, iconImageSchema]);
export const productIconSettingSchema = z.strictObject({ icon: productIconSchema.nullable() });
export type ProductIconSetting = z.infer<typeof productIconSettingSchema>;

export const sections = [
  'Spending overview',
  'Category breakdown',
  'Top products',
  'Purchase quantities',
] as const;
export const preferencesSchema = z.strictObject({
  displayName: z.string().trim().min(1).max(60).default('Ekansh Gupta'),
  period: z
    .enum(['month', 'previous', '30days', '90days', 'last3months', 'last6months', 'all'])
    .default('month'),
  collapsed: z.boolean().default(false),
  thumbnails: z.boolean().default(true),
  model: z
    .string()
    .regex(/^[a-zA-Z0-9_.:/-]{1,100}$/)
    .default('qwen3:4b'),
  autoClassify: z.boolean().default(true),
  unload: z.boolean().default(true),
  remember: z.boolean().default(true),
  cutoff: z.iso
    .date()
    .refine((s) => s >= CUTOFF)
    .default(CUTOFF),
});
export type Preferences = z.infer<typeof preferencesSchema>;
export const categorySchema = z.strictObject({
  displayName: z
    .string()
    .trim()
    .min(1)
    .max(48)
    .regex(/^[\p{L}\p{M} &'.()/-]+$/u),
  colour: z.string().regex(/^#[0-9a-fA-F]{6}$/),
  icon: z.string().regex(/^[a-z-]{2,32}$/),
});
export const categoryInputSchema = categorySchema.extend({
  // Omit to keep the existing image, or send null to restore the built-in icon.
  image: iconImageSchema.nullable().optional(),
});
export type Category = z.infer<typeof categorySchema> & {
  id: string;
  code: string;
  active: boolean;
  hasImage?: boolean;
};
export interface MerchantInfo {
  id: string;
  displayName: string;
  code: string;
  enabled: boolean;
}
export interface Workspace {
  preferences: Preferences;
  productIconIds: string[];
  categories: Category[];
  merchants: MerchantInfo[];
  lastSync: string | null;
}
export type Money = string | null;
export interface Dates {
  from: string;
  to: string;
  merchant: string;
}
export interface Page<T> {
  rows: T[];
  page: number;
  pages: number;
  total: number;
}
export interface OrderCard {
  id: string;
  externalOrderId: string;
  placedAt: string;
  merchant: string;
  status: string;
  fulfilmentStatus: string;
  listedPaise: Money;
  paidByInvoice: boolean;
  deliveredMerchandisePaise: Money;
  expectedRefundPaise: Money;
  reconciliationStatus: string;
  previews: { productId: string; name: string }[];
  pending: boolean;
}
// Either status can supply the badge when the other is missing.
export const unverifiedOrder = { status: 'UNKNOWN', fulfilmentStatus: 'UNKNOWN' } as const;
export const hasKnownOrderStatus = (o: Pick<OrderCard, 'status' | 'fulfilmentStatus'>) =>
  o.status !== unverifiedOrder.status || o.fulfilmentStatus !== unverifiedOrder.fulfilmentStatus;

export interface Purchase {
  id: string;
  orderId: string;
  productId: string;
  date: string;
  name: string;
  pack: string | null;
  brand: string | null;
  familyId: string | null;
  categoryId: string;
  amount: Money;
  quantity: string | null;
  unit: string | null;
  micros: Money;
  unitPrice: Money;
  packs: number | null;
  link: string | null;
}
export interface LineItem {
  id: string;
  productId: string;
  shipmentId: string | null;
  productName: string;
  packText: string | null;
  quantityText: string | null;
  packsOrdered: number | null;
  packsDelivered: number | null;
  packsRefunded: number | null;
  unitMrpPaise: Money;
  lineMrpPaise: Money;
  unitPricePaise: Money;
  linePurchasePaise: Money;
  deliveredLinePaise: Money;
  discountPaise: Money;
  fulfilmentStatus: string;
  isFree: boolean;
  isPromotional: boolean;
  isFlyer: boolean;
}
export interface OrderDetail extends Omit<OrderCard, 'merchant' | 'previews' | 'pending'> {
  reviewReason: 'delivery' | 'amount' | 'reconciliation' | null;
  invoiceReview: { version: string; lineTotal: string } | null;
  merchant: MerchantInfo;
  sourceUrl: string | null;
  merchandiseSubtotalPaise: Money;
  totalDiscountsPaise: Money;
  additionalChargesPaise: Money;
  confirmedPaidPaise: Money;
  confirmedRefundedPaise: Money;
  snapshotComplete: boolean;
  items: LineItem[];
  shipments: {
    id: string;
    sequence: number;
    status: string;
    deliveryType: string | null;
    deliveredAt: string | null;
  }[];
  adjustments: {
    id: string;
    type: string;
    description: string | null;
    amountPaise: Money;
    includedInOrderTotal: boolean | null;
    includedInMerchandise: boolean | null;
  }[];
  payments: {
    id: string;
    method: string;
    provider: string | null;
    status: string;
    amountPaise: Money;
    source: string;
    paidAt: string | null;
  }[];
  refunds: {
    id: string;
    reason: string | null;
    status: string;
    expectedPaise: Money;
    confirmedPaise: Money;
    completedAt: string | null;
    initiatedAt: string | null;
  }[];
  rewards: {
    id: string;
    type: string;
    direction: string;
    quantityMicros: string;
    equivalentPaise: Money;
  }[];
  net: Money;
  redeemed: Money;
  differences: string[];
}
export interface Ranked {
  id: string;
  iconProductId?: string;
  name: string;
  amount: Money;
  orders: number;
  categoryId: string;
  colour: string;
  share: number | null;
}
export interface Point {
  label: string;
  amount: Money;
}
export interface Dashboard {
  spent: Money;
  paid: Money;
  awaitingDelivery: number;
  missingAmounts: number;
  firstReviewId: string | null;
  delivered: number;
  average: Money;
  pending: Money;
  pendingCount: number;
  orderCount: number;
  previous: Money;
  cash: Money;
  discounts: Money;
  charges: Money;
  products: number;
  rewards: string[];
  series: (Point & { orders: number })[];
  categories: Ranked[];
  recent: OrderCard[];
  frequent: Ranked[];
  unresolved: number;
}
export interface ProductCard {
  id: string;
  name: string;
  family: string | null;
  categoryId: string;
  brand: string | null;
  manual: boolean;
  variant: string | null;
  type: string | null;
  promotional: boolean;
}
export interface ProductDetail {
  name: string;
  categoryId: string;
  amount: Money;
  orders: number;
  brands: number;
  first: string | null;
  last: string | null;
  frequency: string;
  units: {
    unit: string;
    quantity: string;
    average: Money;
    min: Money;
    max: Money;
    prices: Point[];
    quantities: Point[];
  }[];
  monthly: Point[];
  history: Page<Purchase>;
  products: ProductCard[];
  unknown: number;
}
export interface CategoryDetail {
  families: Ranked[];
  products: Page<ProductCard & { amount: Money }>;
}
export interface QueueStats {
  unclassified: number;
  pending: number;
  running: number;
  failed: number;
  completed: number;
  lastError: string | null;
}
export interface Run {
  id: string;
  startedAt: string;
  completedAt: string | null;
  status: string;
  cancelled: boolean;
  ordersDiscovered: number;
  ordersImported: number;
  ordersUpdated: number;
  ordersSkipped: number;
  ordersFailed: number;
  errorSummary: string | null;
  issues: { id: string; description: string; type: string; severity: string }[];
}
export interface Backup {
  name: string;
  size: number;
  date: string;
}
export interface StorageInfo {
  size: number;
  orders: number;
  products: number;
  backups: Backup[];
  canOpen: boolean;
}
export interface Preview {
  id: string;
  records: {
    index: number;
    order: string;
    date: string;
    amount: Money;
    discount: Money;
    products: string[];
    evidence: string[];
    warnings: string[];
    duplicate: boolean;
    invoice: boolean;
  }[];
  errors: string[];
}
export type ScanEvent =
  | { kind: 'progress'; message: string }
  | { kind: 'error'; message: string }
  | { kind: 'preview'; preview: Preview; notice: string };
export interface SyncProgress {
  id: string;
  state: 'running' | 'cancelled' | 'failed' | 'complete' | 'partial' | 'unchanged';
  total: number;
  imported: number;
  updated: number;
  skipped: number;
  failed: number;
  message: string;
}
export interface ReportView {
  html: string;
  page: number;
  pages: number;
}
