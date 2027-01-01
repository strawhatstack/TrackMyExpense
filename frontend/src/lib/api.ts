import { useQuery, QueryClient } from '@tanstack/react-query';
import {
  formatINR,
  ZONE,
  CUTOFF,
  type Preferences,
  type Money,
  type Workspace,
  type Dates,
  type SyncProgress,
  type QueueStats,
} from '@trackmyexpense/shared';
import { createContext, useContext } from 'react';

export const client = new QueryClient({
  defaultOptions: {
    queries: {
      networkMode: 'always',
      staleTime: 45000,
      retry: false,
      refetchOnWindowFocus: false,
      gcTime: 180000,
    },
  },
});
export async function request<T>(
  path: string,
  body?: unknown,
  method = body === undefined ? 'GET' : 'POST',
  signal?: AbortSignal,
): Promise<T> {
  const result = await fetch('/api/' + path, {
    method,
    signal,
    redirect: 'error',
    headers:
      body === undefined ? {} : { 'Content-Type': 'application/json', 'X-TrackMyExpense': '1' },
    body: JSON.stringify(body),
  });
  if (!result.ok)
    throw new Error(
      (await result.json().catch(() => null))?.error?.message ??
        'The local service is unavailable.',
    );
  return result.headers.get('content-type')?.startsWith('application/pdf')
    ? (result.blob() as Promise<T>)
    : result.json();
}
export function useData<T>(path: string, params: object = {}, enabled = true) {
  const p = new URLSearchParams();
  for (const [k, v] of Object.entries(params)) if (v != null && v !== '') p.set(k, String(v));
  return useQuery({
    queryKey: [path, params],
    queryFn: ({ signal }) => request<T>(path + '?' + p, undefined, 'GET', signal),
    enabled,
  });
}
export const money = (v?: Money) => (v == null ? '—' : formatINR(BigInt(v)).replace(/\.00$/, ''));
export const title = (s: string) =>
  s
    .replaceAll('_', ' ')
    .toLowerCase()
    .replace(/^./, (c) => c.toUpperCase());
export const stamp = (s?: string | null, time = false, year = false) =>
  !s
    ? '—'
    : new Date(s).toLocaleString('en-IN', {
        timeZone: ZONE,
        day: 'numeric',
        month: 'short',
        year: year ? 'numeric' : undefined,
        hour: time ? 'numeric' : undefined,
        minute: time ? '2-digit' : undefined,
        hour12: true,
      });
const monthFormat = new Intl.DateTimeFormat('en-IN', {
  timeZone: ZONE,
  month: 'short',
  year: '2-digit',
});
export const shortMonth = (month: string) => monthFormat.format(new Date(month + '-01'));
export const today = () =>
  new Intl.DateTimeFormat('en-CA', {
    timeZone: ZONE,
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
  }).format(new Date());
export const periodOptions: [Preferences['period'], string][] = [
  ['month', 'This month'],
  ['previous', 'Last month'],
  ['30days', 'Last 30 days'],
  ['90days', 'Last 90 days'],
  ['last3months', 'Last 3 full months'],
  ['last6months', 'Last 6 full months'],
  ['all', 'All time'],
];

export const completedMonths: Partial<Record<Preferences['period'], number>> = {
  previous: 1,
  last3months: 3,
  last6months: 6,
};

export function period(key: Preferences['period'], end = today()) {
  const start = end.slice(0, 7) + '-01';
  const months = completedMonths[key];
  let from = start,
    to = end;
  if (key === 'all') {
    from = CUTOFF;
  } else if (months) {
    // Start on the first so month arithmetic also works on the 29th–31st.
    const first = new Date(start);
    first.setUTCMonth(first.getUTCMonth() - months);
    from = first.toISOString().slice(0, 10);
    to = new Date(Date.parse(start) - 86400000).toISOString().slice(0, 10);
  } else if (key === '30days' || key === '90days') {
    const days = key === '30days' ? 30 : 90;
    from = new Date(Date.parse(end) - (days - 1) * 86400000).toISOString().slice(0, 10);
  }
  return { from: from < CUTOFF ? CUTOFF : from, to: to < CUTOFF ? CUTOFF : to };
}
export const describe = (e: unknown) => (e instanceof Error ? e.message : 'Please try again.');
export const send = (type: string, extra: object = {}) =>
  window.postMessage({ source: 'tme-workspace', type, ...extra }, location.origin);
export interface Context extends Workspace {
  dates: Dates;
  change: (patch: Partial<Dates>) => void;
  save: (patch: Partial<Preferences>) => Promise<void>;
  toast: (text: string) => void;
  open: () => void;
  scan: () => void;
  companionScan: () => void;
  automatic: boolean;
  connection: string;
  sync?: SyncProgress | null;
  jobs?: QueueStats;
  queue: (mode: 'eligible' | 'pending' | 'selected' | 'retry', ids?: string[]) => Promise<void>;
}
export const WorkspaceContext = createContext<Context | null>(null);
export const useSpace = () => useContext(WorkspaceContext)!;
export const refresh = () => client.invalidateQueries();
