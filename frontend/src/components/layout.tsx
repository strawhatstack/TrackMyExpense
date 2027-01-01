import { useCallback, useEffect, useRef, useState, Suspense } from 'react';
import { Outlet, NavLink, Link, useLocation, useNavigate } from 'react-router-dom';
import { useQuery } from '@tanstack/react-query';
import {
  LayoutGrid,
  ShoppingCart,
  Box,
  Tag,
  ChartNoAxesColumn,
  Settings,
  PanelLeftClose,
  PanelLeftOpen,
  X,
} from 'lucide-react';
import type {
  Workspace,
  SyncProgress,
  QueueStats,
  Dates,
  Preferences,
} from '@trackmyexpense/shared';
import {
  useSpace,
  WorkspaceContext,
  useData,
  period,
  request,
  refresh,
  client,
  describe,
  send,
} from '@/lib/api';
import { LoadingState, Results } from './common';
import { SyncProgressDialog } from './sync';

const nav = [
  ['Dashboard', LayoutGrid],
  ['Orders', ShoppingCart],
  ['Products', Box],
  ['Categories', Tag],
  ['Reports', ChartNoAxesColumn],
  ['Settings', Settings],
] as const;
function Sidebar() {
  const {
    preferences: { displayName, collapsed },
    save,
  } = useSpace();
  return (
    <aside className="side">
      <Link className="brand" to="/dashboard" aria-label="TrackMyExpense">
        <img src="/logo.svg" alt="" />
        <span>TrackMyExpense</span>
      </Link>
      <nav>
        {nav.map(([name, Icon]) => (
          <NavLink key={name} to={'/' + name.toLowerCase()} aria-label={name} title={name}>
            <Icon />
            <span>{name}</span>
          </NavLink>
        ))}
      </nav>
      <button
        className="sideToggle iconBtn"
        title={collapsed ? 'Expand navigation' : 'Collapse navigation'}
        onClick={() => save({ collapsed: !collapsed })}
      >
        {collapsed ? <PanelLeftOpen /> : <PanelLeftClose />}
      </button>
      <Link to="/settings" className="profile">
        <b>
          {displayName
            .split(/\s+/)
            .slice(0, 2)
            .map((s) => s[0])
            .join('')
            .toUpperCase()}
        </b>
        <div>
          <strong>{displayName}</strong>
          <small>Local workspace</small>
        </div>
      </Link>
    </aside>
  );
}
export function AppLayout() {
  const query = useData<Workspace>('settings');
  return <Results query={query}>{(workspace) => <Shell workspace={workspace} />}</Results>;
}
function Shell({ workspace }: { workspace: Workspace }) {
  const [dates, set] = useState<Dates>(() => ({
    ...period(workspace.preferences.period),
    merchant: '',
  }));
  const [dialog, show] = useState<'files' | 'scan' | 'selenium' | null>(null),
    [automatic, setAutomatic] = useState(false),
    [message, notify] = useState(''),
    [connection, connect] = useState('absent');
  const navigate = useNavigate();
  const { pathname, search } = useLocation(),
    section = pathname.split('/')[1] ?? '',
    browsing = section === 'orders' || section === 'products',
    timer = useRef(0);
  const toast = useCallback((text: string) => {
    notify(text);
    window.clearTimeout(timer.current);
    timer.current = window.setTimeout(() => notify(''), 5200);
  }, []);
  const { data: sync } = useQuery({
    queryKey: ['sync'],
    queryFn: () => request<SyncProgress | null>('sync'),
    refetchInterval: (q) => (q.state.data?.state === 'running' ? 700 : false),
  });
  const { data: jobs } = useQuery({
    queryKey: ['classifications'],
    queryFn: () => request<QueueStats>('classifications'),
    refetchInterval: (q) => (q.state.data?.pending || q.state.data?.running ? 2200 : false),
  });
  const previous = useRef<string | undefined>(undefined),
    worked = useRef(false);
  useEffect(() => {
    if (sync && previous.current === 'running' && sync.state !== 'running') {
      toast(sync.message);
      void refresh();
    }
    previous.current = sync?.state;
    const active = !!(jobs?.pending || jobs?.running);
    if (worked.current && !active) void refresh();
    worked.current = active;
  }, [sync, jobs, toast]);
  useEffect(() => {
    const receive = (e: MessageEvent) => {
      if (e.origin !== location.origin || e.source !== window || e.data?.source !== 'tme-extension')
        return;
      const type = e.data.type;
      if (['available', 'paired'].includes(type)) {
        connect(type);
        setAutomatic(e.data.automatic === true);
      }
      if (type === 'invalid') toast('Pairing failed. Reopen the companion to check the code.');
      if (connection !== 'paired') return;
      if (type === 'import') show((current) => current ?? 'files');
      if (type === 'scan-open' && automatic) show((current) => current ?? 'scan');
      if (type === 'cancel' && sync?.state === 'running')
        void request('sync/cancel', { id: sync.id }).catch((e) => toast(describe(e)));
    };
    window.addEventListener('message', receive);
    send('detect');
    return () => window.removeEventListener('message', receive);
  }, [sync, toast, connection, automatic]);
  useEffect(() => {
    if (connection === 'paired')
      send('progress', {
        active: sync?.state === 'running',
        text: sync
          ? sync.message +
            ' ' +
            sync.imported +
            ' new, ' +
            sync.updated +
            ' updated, ' +
            sync.skipped +
            ' skipped, ' +
            sync.failed +
            ' failed.'
          : 'Ready to sync Zepto orders in this Chrome window.',
      });
  }, [sync, connection]);
  async function save(patch: Partial<Preferences>) {
    try {
      const next = await request<Preferences>('settings', patch, 'PATCH');
      client.setQueryData<Workspace>(
        ['settings', {}],
        (prev) => prev && { ...prev, preferences: next },
      );
      if (patch.period) set((d) => ({ ...d, ...period(next.period) }));
    } catch (e) {
      toast(describe(e));
    }
  }
  async function queue(mode: 'eligible' | 'pending' | 'retry' | 'selected', ids?: string[]) {
    try {
      const { queued } = await request<{ queued: number }>('classifications/queue', { mode, ids });
      toast(queued ? queued + ' queued for local classification.' : 'No eligible products.');
      await refresh();
    } catch (e) {
      toast(describe(e));
    }
  }
  return (
    <WorkspaceContext.Provider
      value={{
        ...workspace,
        dates,
        change: (patch) => {
          set((d) => ({ ...d, ...patch }));
          if (browsing && pathname !== '/' + section)
            navigate({ pathname: '/' + section, search }, { replace: true });
        },
        open: () => show('files'),
        automatic,
        scan: () => show(sync?.state === 'running' ? 'files' : 'selenium'),
        companionScan: () => show('scan'),
        save,
        toast,
        connection,
        sync,
        jobs,
        queue,
      }}
    >
      <div className={'shell' + (workspace.preferences.collapsed ? ' compact' : '')}>
        <Sidebar />
        <main key={browsing ? [section, dates.from, dates.to].join('/') : section}>
          <Suspense fallback={<LoadingState />}>
            <Outlet />
          </Suspense>
        </main>
      </div>
      {dialog && <SyncProgressDialog mode={dialog} close={() => show(null)} />}
      {message && (
        <div role="status" className="toast">
          {message}
          <button onClick={() => notify('')} aria-label="Dismiss notification">
            <X />
          </button>
        </div>
      )}
    </WorkspaceContext.Provider>
  );
}
