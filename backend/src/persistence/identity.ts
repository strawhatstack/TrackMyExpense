export class ImportConflict extends Error {
  constructor(reason: string) {
    super(reason);
    this.name = 'ImportConflict';
  }
}

export function normaliseIdentity(value: string): string {
  return value.normalize('NFKC').trim().replace(/\s+/g, ' ').toLowerCase();
}

// External and fallback identities must converge. Never reassign an existing financial record.
export function resolveIdentity<T extends { id: string }>(
  candidates: T[],
  external: string | null | undefined,
  readExternal: (row: T) => string | null,
  matchesFallback: (row: T) => boolean,
) {
  const matches = candidates.filter(
    (row) => matchesFallback(row) || (external && readExternal(row) === external),
  );
  const found = matches[0];
  if (
    matches.length > 1 ||
    (found && external && readExternal(found) && readExternal(found) !== external)
  ) {
    throw new ImportConflict('Conflicting source identifiers');
  }
  return found;
}

export function referencedId(
  ids: Map<string | number, string>,
  key: string | number | null | undefined,
) {
  if (key == null) return null;
  const id = ids.get(key);
  if (!id) throw new ImportConflict('Unresolved parent reference');
  return id;
}

export function fill<T>(known: T | null | undefined, incoming: T | null | undefined): T | null {
  return known ?? incoming ?? null;
}

export function progress<T extends string>(
  known: T | undefined,
  incoming: T | undefined,
  stages: readonly T[],
): T {
  const before = known ?? stages[0]!;
  if (incoming === undefined || stages.indexOf(incoming) <= stages.indexOf(before)) return before;
  return incoming;
}

// A fragment can add evidence, but cannot reverse a final fulfilment outcome.
export function fulfilmentProgress<T extends string>(
  known: T | undefined,
  incoming: T | undefined,
  stages: readonly T[],
  complete: boolean,
): T {
  if (!complete && known && ['COMPLETED', 'DELIVERED', 'CANCELLED', 'OUT_OF_STOCK'].includes(known))
    return known;
  return progress(known, incoming, stages);
}

// Retain only recognised public path segments and known identifiers, never arbitrary URL text.
export function publicUrl(
  raw: string | null | undefined,
  website: string,
  allowed: (string | null | undefined)[],
) {
  if (!raw) return null;
  const url = new URL(raw);
  if (
    url.protocol !== 'https:' ||
    url.origin !== new URL(website).origin ||
    url.username ||
    url.password
  )
    return null;
  const safe = new Set([
    'orders',
    'order',
    'order-details',
    'details',
    'products',
    'product',
    'p',
    'pn',
    'pid',
    'images',
    'assets',
    ...allowed,
  ]);
  const parts = url.pathname.split('/').filter(Boolean);
  if (
    !parts.length ||
    parts.some(
      (p) =>
        !/^[a-zA-Z0-9_-][a-zA-Z0-9._-]*$/.test(p) ||
        !safe.has(p.replace(/\.(?:png|webp|jpe?g)$/i, '')),
    )
  )
    return null;
  return url.origin + url.pathname;
}
