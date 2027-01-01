import { MAX_INT64 } from './money.js';

const UNITS = {
  G: { dimension: 'WEIGHT', factor: 1n, suffix: 'g' },
  KG: { dimension: 'WEIGHT', factor: 1000n, suffix: 'kg' },
  ML: { dimension: 'VOLUME', factor: 1n, suffix: 'ml' },
  L: { dimension: 'VOLUME', factor: 1000n, suffix: 'L' },
  PCS: { dimension: 'COUNT', factor: 1n, suffix: 'pcs' },
} as const;
type Unit = keyof typeof UNITS;
export type Quantity =
  | { dimension: 'WEIGHT'; unit: 'G'; micros: bigint }
  | { dimension: 'VOLUME'; unit: 'ML'; micros: bigint }
  | { dimension: 'COUNT'; unit: 'PCS'; micros: bigint };

const aliases = new Map<string, Unit>([
  ...['g', 'gm', 'gms', 'gram', 'grams'].map((s) => [s, 'G'] as const),
  ...['kg', 'kgs', 'kilogram', 'kilograms'].map((s) => [s, 'KG'] as const),
  ...['ml', 'millilitre', 'millilitres', 'milliliter', 'milliliters'].map(
    (s) => [s, 'ML'] as const,
  ),
  ...['l', 'ltr', 'litre', 'litres', 'liter', 'liters'].map((s) => [s, 'L'] as const),
  ...['pc', 'pcs', 'piece', 'pieces', 'dozen'].map((s) => [s, 'PCS'] as const),
]);

export function normalisePack(original: string): { original: string; quantity: Quantity | null } {
  const unknown = { original, quantity: null };
  if (original.length > 200) return unknown;
  const match = /^(?:(\d+)\s*[x×]\s*)?(\d+)(?:\.(\d+))?\s*([a-z]+)$/i.exec(original.trim());
  if (!match) return unknown;
  const [, multi, whole, fraction = '', unitText] = match;
  const name = unitText!.toLowerCase();
  const unit = aliases.get(name);
  if (!unit) return unknown;

  const count = BigInt(multi ?? '1') * (name === 'dozen' ? 12n : 1n);
  const numerator = BigInt(whole! + fraction) * count * UNITS[unit].factor * 1_000_000n;
  const denominator = 10n ** BigInt(fraction.length);
  if (numerator % denominator !== 0n) return unknown;
  const micros = numerator / denominator;
  if (micros <= 0n || micros > MAX_INT64) return unknown;

  switch (UNITS[unit].dimension) {
    case 'WEIGHT':
      return { original, quantity: { dimension: 'WEIGHT', unit: 'G', micros } };
    case 'VOLUME':
      return { original, quantity: { dimension: 'VOLUME', unit: 'ML', micros } };
    case 'COUNT':
      return { original, quantity: { dimension: 'COUNT', unit: 'PCS', micros } };
  }
}

export function quantityForPacks(pack: Quantity | null, packs: number | null): Quantity | null {
  if (pack === null || packs === null) return null;
  if (!Number.isSafeInteger(packs) || packs < 0) throw new RangeError('Invalid pack count');
  return { ...pack, micros: pack.micros * BigInt(packs) };
}

export function addQuantities(a: Quantity, b: Quantity): Quantity {
  if (a.dimension !== b.dimension) throw new TypeError('Incompatible dimensions');
  return { ...a, micros: a.micros + b.micros };
}

export function formatQuantity(quantity: Quantity, preferred?: Unit): string {
  const large = quantity.micros >= 1_000_000_000n;
  const unit =
    preferred ??
    (large && quantity.unit === 'G' ? 'KG' : large && quantity.unit === 'ML' ? 'L' : quantity.unit);
  const { dimension, factor, suffix } = UNITS[unit];
  if (dimension !== quantity.dimension) throw new TypeError('Incompatible display unit');
  const scale = factor * 1_000_000n;
  const fraction = String(quantity.micros % scale)
    .padStart(scale.toString().length - 1, '0')
    .replace(/0+$/, '');
  return `${quantity.micros / scale}${fraction ? '.' + fraction : ''} ${suffix}`;
}
