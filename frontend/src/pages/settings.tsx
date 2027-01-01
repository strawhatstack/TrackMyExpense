import { useState, type ReactNode } from 'react';
import { Link } from 'react-router-dom';
import {
  CalendarDays,
  Clock,
  Download,
  Upload,
  History,
  Database,
  FolderOpen,
  RefreshCw,
  ChevronDown,
  Settings2,
} from 'lucide-react';
import {
  CUTOFF,
  type Page,
  type Run,
  type StorageInfo,
  type Preferences,
} from '@trackmyexpense/shared';
import { useSpace, useData, stamp, title, request, describe, send, periodOptions } from '@/lib/api';
import {
  PageHeader,
  FilterDropdown,
  SyncButton,
  Results,
  ConfirmationDialog,
  EmptyState,
  Pager,
  Zepto,
} from '@/components/common';

function Toggle({
  value,
  change,
  children,
}: {
  value: boolean;
  change: (v: boolean) => void;
  children: ReactNode;
}) {
  return (
    <label className="line">
      {children}
      <input
        className="toggle"
        type="checkbox"
        role="switch"
        checked={value}
        onChange={() => change(!value)}
      />
    </label>
  );
}
function Merchant() {
  const {
    connection,
    automatic,
    lastSync,
    preferences: p,
    save,
    sync,
    open,
    companionScan,
  } = useSpace();
  const [code, input] = useState('');
  return (
    <section className="panel stack">
      <div className="between">
        <h2>
          <Zepto />
          Zepto sync
        </h2>
        <span className="tag good">Selenium</span>
      </div>
      <div>
        <div className="line">
          <b>
            <RefreshCw />
            Sync mode
          </b>
          On demand
        </div>
        <label className="line">
          <b>
            <CalendarDays />
            Import from
          </b>
          <input
            type="date"
            value={p.cutoff}
            min={CUTOFF}
            onChange={(e) => {
              if (e.target.validity.valid && e.target.value) void save({ cutoff: e.target.value });
            }}
          />
        </label>
        <div className="line">
          <b>
            <Clock />
            Last sync
          </b>
          {lastSync ? stamp(lastSync, true, true) : 'Never'}
        </div>
        <div className="line">
          <b>Optional Chrome companion</b>
          {connection === 'paired' ? (
            <button className="link" onClick={() => send('disconnect')}>
              Disconnect
            </button>
          ) : connection === 'available' ? (
            'Ready to pair'
          ) : (
            'Not detected'
          )}
        </div>
        {connection === 'available' && (
          <form
            className="flexrow pairing"
            onSubmit={(e) => {
              e.preventDefault();
              send('pair', { code });
              input('');
            }}
          >
            <input
              aria-label="Pairing code"
              required
              pattern="[0-9]{6}"
              placeholder="Code from extension"
              value={code}
              onChange={(e) => input(e.target.value)}
            />
            <button className="btn soft">Pair</button>
          </form>
        )}
      </div>
      <p className="muted">
        Sync Zepto opens a temporary Chrome window. Sign in there, then return here to review your
        orders before saving.{' '}
        {connection === 'available' && 'For the companion, click its icon to get a pairing code. '}
        Zepto’s{' '}
        <a
          className="link"
          href="https://www.zepto.com/s/terms-of-service"
          target="_blank"
          rel="noreferrer"
        >
          terms
        </a>{' '}
        restrict automated collection. Use only with permission.
      </p>
      {connection === 'paired' && automatic && (
        <button className="link" onClick={companionScan}>
          Scan this window with the companion
        </button>
      )}
      {sync?.state === 'running' && (
        <progress
          value={sync.imported + sync.skipped + sync.failed + sync.updated}
          max={sync.total}
        />
      )}
      <div className="pair bottom">
        <SyncButton />
        <button className="btn soft" onClick={open}>
          Import documents
        </button>
      </div>
    </section>
  );
}
function LocalAI() {
  const { preferences: p, jobs, queue, save } = useSpace();
  const models = useData<{ connected: boolean; models: string[] }>('classifications/models');
  const choices = models.data?.models ?? [],
    ready = choices.includes(p.model);
  return (
    <section className="panel stack">
      <div className="between">
        <h2>
          <span className="chip">AI</span>Local AI
        </h2>
        <button
          className={'tag ' + (ready ? 'good' : 'amber')}
          onClick={() => models.refetch()}
          title="Refresh installed models"
        >
          {models.isFetching
            ? 'Checking…'
            : ready
              ? 'Connected'
              : models.data?.connected
                ? 'Model missing'
                : 'Offline'}{' '}
          <RefreshCw />
        </button>
      </div>
      <div>
        <div className="line">
          <b>Provider</b>Ollama
        </div>
        <div className="line">
          <b>Model</b>
          <FilterDropdown
            label="Model"
            options={[...new Set([p.model, ...choices])].map((m) => [m, m] as const)}
            value={p.model}
            change={(model) => save({ model })}
          />
        </div>
        <Toggle value={p.autoClassify} change={(autoClassify) => save({ autoClassify })}>
          Classify after imports
        </Toggle>
        <Toggle value={p.unload} change={(unload) => save({ unload })}>
          Unload after classification
        </Toggle>
        <Toggle value={p.remember} change={(remember) => save({ remember })}>
          Remember corrections
        </Toggle>
      </div>
      {jobs && (
        <div className="muted">
          <Link to="/categories/unclassified" className="link">
            {jobs.unclassified} unclassified
          </Link>{' '}
          · {jobs.pending} queued · {jobs.running} running · {jobs.completed} done · {jobs.failed}{' '}
          failed{jobs.lastError && <p className="warn">{jobs.lastError}</p>}
        </div>
      )}
      <div className="flexrow wrap bottom">
        <button className="btn soft small" onClick={() => queue('pending')}>
          Classify missing
        </button>
        <button className="btn soft small" disabled={!jobs?.failed} onClick={() => queue('retry')}>
          Retry failed
        </button>
        <button className="link" disabled={!!jobs?.running} onClick={() => queue('eligible')}>
          Reclassify eligible
        </button>
      </div>
    </section>
  );
}
const size = (n: number) => (n / 1048576).toFixed(2) + ' MB';
function Storage() {
  const query = useData<StorageInfo>('backups'),
    { toast } = useSpace();
  const [name, choose] = useState(''),
    [busy, wait] = useState(false);
  async function action(open: boolean) {
    wait(true);
    try {
      await request(open ? 'backups/open' : 'backups', {});
      if (!open) {
        toast('Backup created on this Mac.');
        await query.refetch();
      }
    } catch (e) {
      toast(describe(e));
    } finally {
      wait(false);
    }
  }
  return (
    <section className="panel stack">
      <div className="between">
        <h2>
          <Database />
          Local storage
        </h2>
        {query.data?.canOpen && (
          <button
            onClick={() => action(true)}
            aria-label="Open backup folder"
            title="Open backup folder"
            className="iconBtn"
          >
            <FolderOpen />
          </button>
        )}
      </div>
      <Results query={query}>
        {(data) => (
          <>
            <div>
              <div className="line">
                <b>SQLite · On this Mac</b>
                {size(data.size)}
              </div>
              <div className="line">
                <b>{data.orders} orders</b>
                {data.products} products
              </div>
              <div className="line">
                <b>Last backup</b>
                {data.backups.length ? stamp(data.backups[0]!.date, true, true) : 'Never'}
              </div>
            </div>
            <div className="pair bottom">
              <button disabled={busy} className="btn soft" onClick={() => action(false)}>
                <Download />
                Back up database
              </button>
              <button
                disabled={!data.backups.length || busy}
                className="btn soft"
                onClick={() => choose(data.backups[0]!.name)}
              >
                <Upload />
                Restore backup
              </button>
            </div>
            {name && (
              <ConfirmationDialog
                heading="Restore local backup"
                close={() => choose('')}
                action="Restore database"
                submit={async () => {
                  await request('backups/restore', { name, confirmation: 'RESTORE' });
                  location.reload();
                }}
              >
                <p>
                  This replaces the current workspace. A safety backup will be made before replacing
                  any records.
                </p>
                <FilterDropdown
                  label="Backup"
                  value={name}
                  change={choose}
                  options={data.backups.map(
                    (b) =>
                      [
                        b.name,
                        (b.name.startsWith('safety') ? 'Safety · ' : '') +
                          stamp(b.date, true, true) +
                          ' · ' +
                          size(b.size) +
                          ' · ' +
                          b.name.slice(-9, -3),
                      ] as const,
                  )}
                />
                <label>
                  Type RESTORE to confirm
                  <input required autoComplete="off" pattern="RESTORE" />
                </label>
              </ConfirmationDialog>
            )}
          </>
        )}
      </Results>
    </section>
  );
}
function runRemainder(r: Run) {
  const count =
    r.ordersDiscovered - r.ordersImported - r.ordersUpdated - r.ordersSkipped - r.ordersFailed;
  if (count <= 0) return '';
  return ' · ' + count + (r.cancelled ? ' unprocessed' : ' excluded before import');
}
function SyncHistory() {
  const [page, change] = useState(1);
  const query = useData<Page<Run>>('sync/history', { page, limit: 5 });
  return (
    <section className="panel stack">
      <h2>
        <History />
        Sync history
      </h2>
      <Results query={query}>
        {(data) => (
          <div>
            {!data.rows.length && (
              <EmptyState icon={History} heading="No sync history">
                Imports and any issues will be listed here.
              </EmptyState>
            )}
            {data.rows.map((r) => (
              <details key={r.id}>
                <summary className="between">
                  {stamp(r.startedAt, true, true)}
                  <span className={'tag ' + (r.status === 'COMPLETED' ? 'good' : 'amber')}>
                    {r.cancelled
                      ? 'Cancelled'
                      : r.status === 'PARTIAL' && !r.ordersUpdated && !r.ordersImported
                        ? 'Unchanged'
                        : title(r.status)}
                    <ChevronDown />
                  </span>
                </summary>
                <p>
                  {r.ordersDiscovered} found · {r.ordersImported} imported · {r.ordersUpdated}{' '}
                  updated · {r.ordersSkipped} skipped · {r.ordersFailed} failed
                  {runRemainder(r)}
                </p>
                {r.errorSummary && <p className="warn">{r.errorSummary}</p>}
                {r.issues.map((i) => (
                  <small key={i.id}>
                    {title(i.severity)} · {i.description}
                  </small>
                ))}
              </details>
            ))}
            {data.pages > 1 && <Pager data={data} change={change} />}
          </div>
        )}
      </Results>
    </section>
  );
}
function PreferencesPanel() {
  const { preferences: p, save } = useSpace();
  return (
    <section className="panel stack">
      <div className="between">
        <h2>
          <Settings2 />
          Workspace preferences
        </h2>
        <Link className="link" to="/status">
          Service status
        </Link>
      </div>
      <div className="pair">
        <div>
          <form
            className="line"
            onSubmit={(e) => {
              e.preventDefault();
              void save({ displayName: String(new FormData(e.currentTarget).get('name')) });
            }}
          >
            <input
              name="name"
              aria-label="Display name"
              required
              maxLength={60}
              defaultValue={p.displayName}
            />
            <button className="btn small soft">Save name</button>
          </form>
          <div className="line">
            Default period
            <FilterDropdown
              label="Default period"
              options={periodOptions}
              value={p.period}
              change={(period) => save({ period: period as Preferences['period'] })}
            />
          </div>
        </div>
        <div>
          <Toggle value={p.collapsed} change={(collapsed) => save({ collapsed })}>
            Collapse sidebar
          </Toggle>
          <Toggle value={p.thumbnails} change={(thumbnails) => save({ thumbnails })}>
            Product thumbnails
          </Toggle>
        </div>
      </div>
    </section>
  );
}
export default function Settings() {
  return (
    <>
      <PageHeader heading="Settings" date={false} />
      <div className="stack">
        <div className="pair settings">
          <Merchant />
          <LocalAI />
          <Storage />
          <SyncHistory />
        </div>
        <PreferencesPanel />
      </div>
    </>
  );
}
