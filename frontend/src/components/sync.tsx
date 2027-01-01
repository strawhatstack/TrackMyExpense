import { useRef, useState, useEffect } from 'react';
import { FileUp, LoaderCircle, CheckCircle2, Info } from 'lucide-react';
import type { Preview, SyncProgress } from '@trackmyexpense/shared';
import { client, request, useSpace, stamp, describe, money } from '@/lib/api';
import { ScanError, scanBrowser, scanPages } from '@/lib/scan';
import { Dialog } from './common';
const supported = ['json', 'csv', 'pdf', 'jpeg', 'jpg', 'png', 'htm', 'html', 'txt'];
function load(file: File) {
  return new Promise<{ kind: string; data: string }>((resolve, reject) => {
    const reader = new FileReader(),
      kind = file.name.split('.').pop()!.toLowerCase();
    reader.onload = () => resolve({ kind, data: String(reader.result).split(',')[1]! });
    reader.onerror = () => reject(new Error('Unable to read local file.'));
    reader.readAsDataURL(file);
  });
}
async function review(files: File[], signal: AbortSignal) {
  if (
    files.length > 30 ||
    files.some((f) => !f.size || f.size > 10485760) ||
    files.reduce((n, f) => n + f.size, 0) > 20971520
  )
    throw new Error('Use up to 30 files or pages, 10 MB each and 20 MB in total.');
  return request<Preview>(
    'imports/preview',
    { merchant: 'zepto', files: await Promise.all(files.map(load)) },
    'POST',
    signal,
  );
}
export function SyncProgressDialog({
  close,
  mode,
}: {
  close: () => void;
  mode: 'files' | 'scan' | 'selenium';
}) {
  const scan = mode !== 'files';
  const { sync, preferences } = useSpace();
  const [progress, track] = useState(sync?.state === 'running'),
    [preview, show] = useState<Preview>(),
    [error, setError] = useState(''),
    [busy, wait] = useState(scan && !progress),
    [activity, update] = useState(
      mode === 'selenium' ? 'Starting Chrome…' : 'Connecting to the Chrome companion…',
    ),
    [notice, warn] = useState(''),
    [delivered, setDelivered] = useState<number[]>([]),
    [offerOrders, setOfferOrders] = useState(false),
    [selected, pick] = useState<number[]>([]);
  const records = scan
    ? preview?.records.toSorted((a, b) => Number(a.duplicate) - Number(b.duplicate))
    : preview?.records;
  const controller = useRef(new AbortController()),
    input = useRef<HTMLInputElement>(null);
  const auto = useRef(scan && !progress);
  useEffect(() => {
    const abort = new AbortController();
    controller.current = abort;
    const timer = window.setTimeout(async () => {
      if (!auto.current) return;
      try {
        if (mode === 'selenium') {
          const result = await scanBrowser(abort.signal, update);
          if (!abort.signal.aborted) {
            warn(result.notice);
            show(result.preview);
          }
          return;
        }
        const batch = await scanPages(abort.signal, update);
        update('Checking orders and duplicates on this Mac…');
        warn(batch.notice);
        const result = await review(batch.files, abort.signal);
        if (!abort.signal.aborted) show(result);
      } catch (e) {
        if (!abort.signal.aborted) {
          setError(describe(e));
          setOfferOrders(e instanceof ScanError && e.offerOrders);
        }
      } finally {
        if (!abort.signal.aborted) wait(false);
      }
    }, 0);
    return () => {
      window.clearTimeout(timer);
      controller.current.abort();
    };
  }, [mode]);
  function clear() {
    if (preview) void request('imports/' + preview.id, {}, 'DELETE').catch(() => undefined);
    show(undefined);
    setDelivered([]);
    setError('');
    track(false);
  }
  async function read(list: FileList) {
    if (!list.length || busy) return;
    const files = Array.from(list);
    if (files.some((f) => !supported.includes(f.name.split('.').pop()!.toLowerCase()))) {
      setError('Choose a supported document format.');
      return;
    }
    wait(true);
    setError('');
    controller.current = new AbortController();
    try {
      const result = await review(files, controller.current.signal);
      show(result);
      pick(result.records.filter((r) => !r.duplicate && !r.warnings.length).map((r) => r.index));
    } catch (e) {
      setError(describe(e));
    } finally {
      wait(false);
    }
  }
  async function start() {
    setError('');
    wait(true);
    try {
      const current = await request<SyncProgress>('sync/start', {
        id: preview?.id,
        indices: selected,
        deliveredInvoices: delivered.filter((i) => selected.includes(i)),
        confirmed: true,
      });
      client.setQueryData(['sync'], current);
      show(undefined);
      track(true);
    } catch (e) {
      setError(describe(e));
    } finally {
      wait(false);
    }
  }
  const running = sync?.state === 'running';
  return (
    <Dialog
      heading="Sync Zepto"
      close={() => {
        clear();
        close();
      }}
    >
      {sync && (progress || running) ? (
        <div className="stack">
          <h3 className="flexrow">
            {running ? (
              <LoaderCircle className="spin" />
            ) : sync.state === 'complete' ? (
              <CheckCircle2 />
            ) : (
              <Info />
            )}
            {sync.message}
          </h3>
          <progress
            max={sync.total}
            value={sync.imported + sync.updated + sync.skipped + sync.failed}
          />
          <p>
            {sync.total} selected · {sync.imported} new · {sync.updated} updated · {sync.skipped}{' '}
            skipped · {sync.failed} failed
          </p>
          {running ? (
            <button
              className="btn"
              onClick={() =>
                request('sync/cancel', { id: sync.id }).catch((e) => setError(describe(e)))
              }
            >
              Cancel import
            </button>
          ) : (
            <button className="btn primary" onClick={close}>
              Done
            </button>
          )}
        </div>
      ) : preview ? (
        <div className="stack">
          {mode === 'selenium' && notice && <strong>{notice}</strong>}
          <p>
            Select the orders you’ve checked to enable import. Missing values stay unknown. Previews
            expire after 15 minutes.
            {scan &&
              ' Check item prices, delivery and refunds. A completed refund may have no visible amount. Skip purchases already imported from PDF, as their order numbers can differ.'}
          </p>
          {mode !== 'selenium' && notice && <p className="warn">{notice}</p>}
          {preview.errors.map((e, i) => (
            <p className="warn" key={i}>
              {e}
            </p>
          ))}
          {preview.records.some((r) => !r.duplicate) && (
            <label className="check">
              <input
                type="checkbox"
                checked={selected.length === preview.records.filter((r) => !r.duplicate).length}
                onChange={(e) => {
                  if (!e.target.checked) setDelivered([]);
                  pick(
                    e.target.checked
                      ? preview.records.filter((r) => !r.duplicate).map((r) => r.index)
                      : [],
                  );
                }}
              />
              Select all new and changed records
            </label>
          )}
          {records?.map((r) => (
            <div className="record" key={r.index}>
              <label>
                <span className="between">
                  <span className="flexrow">
                    <input
                      type="checkbox"
                      disabled={r.duplicate}
                      checked={selected.includes(r.index)}
                      onChange={(e) => {
                        if (!e.target.checked)
                          setDelivered((prev) => prev.filter((i) => i !== r.index));
                        pick(
                          e.target.checked
                            ? [...selected, r.index]
                            : selected.filter((i) => i !== r.index),
                        );
                      }}
                    />
                    <b>#{r.order}</b>
                  </span>
                  {money(r.amount)}
                </span>
                <small>
                  {stamp(r.date, !r.invoice, true)} ·{' '}
                  {r.invoice ? 'Invoice' : 'Discount ' + money(r.discount)}
                </small>
                {r.products.map((item, i) => (
                  <span key={i}>{item}</span>
                ))}
                {r.evidence.map((v, i) => (
                  <small key={i}>{v}</small>
                ))}
                {r.duplicate ? (
                  <b>Duplicate · skipped</b>
                ) : (
                  r.warnings.length > 0 && <small className="warn">{r.warnings.join(' ')}</small>
                )}
              </label>
              {r.invoice && !r.duplicate && (
                <label className="check">
                  <input
                    type="checkbox"
                    disabled={busy || !selected.includes(r.index)}
                    checked={delivered.includes(r.index)}
                    onChange={(e) =>
                      setDelivered(
                        e.target.checked
                          ? [...delivered, r.index]
                          : delivered.filter((i) => i !== r.index),
                      )
                    }
                  />
                  I received all items. Mark {money(r.amount)} as paid by invoice.
                </label>
              )}
            </div>
          ))}
          <div className="actions sticky">
            <button
              className="btn"
              onClick={() => {
                clear();
                if (scan) close();
              }}
              disabled={busy}
            >
              {scan ? 'Discard preview' : 'Back'}
            </button>
            <button onClick={start} className="btn primary" disabled={busy || !selected.length}>
              Confirm import ({selected.length})
            </button>
          </div>
        </div>
      ) : busy ? (
        <div className="state">
          <LoaderCircle className="spin" />
          <span role="status">{scan ? activity : 'Reading documents on this Mac…'}</span>
          <button className="link" onClick={close}>
            Cancel
          </button>
        </div>
      ) : scan ? (
        <div className="stack">
          <p role="alert" className="warn">
            {error}
          </p>
          <div className="actions">
            {offerOrders && (
              <a
                className="btn soft"
                href="https://www.zepto.com/account/orders"
                target="_blank"
                rel="noreferrer"
              >
                Open Zepto Orders
              </a>
            )}
            <button className="btn" onClick={close}>
              Close
            </button>
          </div>
        </div>
      ) : (
        <div className="stack">
          <p>
            Import your saved Zepto documents from {stamp(preferences.cutoff, false, true)} onwards.
          </p>
          <input
            hidden
            ref={input}
            type="file"
            multiple
            accept={supported.map((s) => '.' + s).join(',')}
            onChange={(e) => {
              void read(e.target.files!);
              e.target.value = '';
            }}
          />
          <button
            className="drop"
            onClick={() => input.current?.click()}
            onDragOver={(e) => e.preventDefault()}
            onDrop={(e) => {
              e.preventDefault();
              void read(e.dataTransfer.files);
            }}
          >
            <FileUp />
            <b>Choose files or drop them here</b>
            <small>PDF, HTML, TXT, JSON, CSV, JPG or PNG</small>
          </button>
          <p className="muted">
            30 files · 10 MB each · 20 MB total. Choose the Zepto tax invoice for each order. Credit
            notes are unsupported. Check all items in the preview.
          </p>
        </div>
      )}
      {error && (!scan || preview || progress) && (
        <p role="alert" className="warn">
          {error}
        </p>
      )}
    </Dialog>
  );
}
