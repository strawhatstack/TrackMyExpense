// SQLite INTEGER is signed 64-bit. Keep intermediate calculations in arbitrary precision.
export const MAX_INT64 = (1n << 63n) - 1n;
export type Paise = bigint | null;

export function checkInt64(value: bigint): bigint {
  if (value < -MAX_INT64 - 1n || value > MAX_INT64)
    throw new RangeError('Outside SQLite integer range');
  return value;
}

// Accept ungrouped and Indian-grouped rupees. Never convert through a JS number.
export function parseINR(input: string): bigint {
  const value = input.trim();
  if (value.length > 40) throw new RangeError('Price too long');
  const match = /^(-?)(?:₹|INR)?[ \t]*(\d+|[1-9]\d?(?:,\d{2})*,\d{3})(?:\.(\d{1,2}))?$/.exec(value);
  if (!match) throw new TypeError('Invalid INR price');
  const rupees = BigInt(match[2]!.replaceAll(',', ''));
  const fraction = BigInt((match[3] ?? '').padEnd(2, '0'));
  return checkInt64((rupees * 100n + fraction) * (match[1] ? -1n : 1n));
}

export function formatINR(value: bigint): string {
  const absolute = value < 0n ? -value : value;
  const rupees = (absolute / 100n).toLocaleString('en-IN');
  return `${value < 0n ? '-' : ''}₹${rupees}.${String(absolute % 100n).padStart(2, '0')}`;
}

export function sumPaise(amounts: Iterable<Paise>): Paise {
  let sum = 0n;
  for (const amount of amounts) {
    if (amount === null) return null;
    sum += amount;
  }
  return sum;
}

// Supply this as the second argument of JSON.stringify for API results.
export function stringifyIntegers(_key: string, value: unknown): unknown {
  return typeof value === 'bigint' ? value.toString() : value;
}
