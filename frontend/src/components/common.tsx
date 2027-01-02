import { useRef, useState, useEffect, type ReactNode, type FormEvent } from 'react';
import {
  CalendarDays,
  ChevronDown,
  ChevronLeft,
  ChevronRight,
  RefreshCw,
  Search,
  X,
  Inbox,
  LoaderCircle,
  TriangleAlert,
  type LucideIcon,
} from 'lucide-react';
import {
  CUTOFF,
  ZONE,
  hasKnownOrderStatus,
  type OrderCard,
  type Page,
} from '@trackmyexpense/shared';
import {
  useSpace,
  period,
  periodOptions,
  completedMonths,
  today,
  stamp,
  title,
  describe,
} from '@/lib/api';
export { ProductThumbnail } from './productThumbnail';

export function LoadingState() {
  return (
    <div className="state">
      <LoaderCircle className="spin" />
      Loading…
    </div>
  );
}
export function ErrorState({ error, retry }: { error: unknown; retry?: () => void }) {
  return (
    <div className="state" role="alert">
      <TriangleAlert />
      {describe(error)}
      <button className="link" onClick={retry ?? (() => location.reload())}>
        Try again
      </button>
    </div>
  );
}
export function Results<T>({
  query,
  children,
}: {
  query: { data?: T; error: unknown; refetch: () => void };
  children: (data: T) => ReactNode;
}) {
  if (query.error) return <ErrorState error={query.error} retry={query.refetch} />;
  return query.data === undefined ? <LoadingState /> : children(query.data);
}
export function EmptyState({
  icon: Icon = Inbox,
  heading,
  children,
  action = false,
  tone = 'violet',
}: {
  icon?: LucideIcon;
  heading: string;
  children?: ReactNode;
  action?: boolean;
  tone?: string;
}) {
  const { open } = useSpace();
  return (
    <div className={'empty ' + tone}>
      <div className="emptyIcon">
        <Icon strokeWidth={1.8} />
      </div>
      <strong>{heading}</strong>
      {children && <p>{children}</p>}
      {action && (
        <button className="link" onClick={open}>
          Import documents
        </button>
      )}
    </div>
  );
}
export function Dialog({
  heading,
  close,
  children,
}: {
  heading: string;
  close: () => void;
  children: ReactNode;
}) {
  const dialog = useRef<HTMLDialogElement>(null);
  useEffect(() => {
    const el = dialog.current!;
    el.showModal();
    return () => el.close();
  }, []);
  return (
    <dialog
      ref={dialog}
      onCancel={(e) => {
        e.preventDefault();
        close();
      }}
      aria-label={heading}
    >
      <div className="between">
        <h2>{heading}</h2>
        <button aria-label="Close" className="iconBtn" onClick={close}>
          <X />
        </button>
      </div>
      {children}
    </dialog>
  );
}
export function ConfirmationDialog({
  heading,
  close,
  children,
  submit,
  action,
  disabled = false,
}: {
  heading: string;
  close: () => void;
  children: ReactNode;
  submit: () => Promise<void>;
  action: string;
  disabled?: boolean;
}) {
  const [busy, setBusy] = useState(false),
    [error, setError] = useState('');
  async function confirm(e: FormEvent) {
    e.preventDefault();
    if (disabled || busy) return;
    setBusy(true);
    try {
      await submit();
      close();
    } catch (e) {
      setError(describe(e));
    } finally {
      setBusy(false);
    }
  }
  return (
    <Dialog heading={heading} close={() => !busy && close()}>
      <form onSubmit={confirm} className="stack">
        {children}
        {error && (
          <p role="alert" className="warn">
            {error}
          </p>
        )}
        <div className="actions">
          <button type="button" className="btn" disabled={busy} onClick={close}>
            Cancel
          </button>
          <button disabled={busy || disabled} className="btn primary">
            {busy ? 'Working…' : action}
          </button>
        </div>
      </form>
    </Dialog>
  );
}
export function DateRangePicker() {
  const {
      dates: { from, to },
      change,
    } = useSpace(),
    [visible, set] = useState(false);
  const month =
    from.endsWith('-01') &&
    from.slice(0, 7) === to.slice(0, 7) &&
    (to === today() || new Date(Date.parse(to) + 86400000).getUTCDate() === 1);
  const label = month
    ? new Date(from).toLocaleDateString('en-IN', { timeZone: ZONE, month: 'long', year: 'numeric' })
    : stamp(from, false, from.slice(0, 4) !== to.slice(0, 4)) + ' – ' + stamp(to, false, true);
  const select = (range: { from: string; to: string }) => {
    change(range);
    set(false);
  };
  return (
    <>
      <button type="button" className="btn dateButton" onClick={() => set(true)}>
        <CalendarDays />
        {label}
        <ChevronDown />
      </button>
      {visible && (
        <Dialog heading="Reporting period" close={() => set(false)}>
          <div className="flexrow wrap">
            {periodOptions.map(([k, option]) => (
              <button
                key={k}
                className="btn small"
                disabled={!!completedMonths[k] && today().slice(0, 7) <= CUTOFF.slice(0, 7)}
                onClick={() => select(period(k))}
              >
                {option}
              </button>
            ))}
          </div>
          <form
            className="stack"
            onSubmit={(e) => {
              e.preventDefault();
              const data = new FormData(e.currentTarget);
              select({ from: String(data.get('from')), to: String(data.get('to')) });
            }}
          >
            <div className="pair">
              <label>
                From
                <input
                  type="date"
                  defaultValue={from}
                  min={CUTOFF}
                  required
                  name="from"
                  onChange={(e) => {
                    (e.target.form!.elements.namedItem('to') as HTMLInputElement).min =
                      e.target.value;
                  }}
                />
              </label>
              <label>
                Through
                <input name="to" type="date" min={from} defaultValue={to} required />
              </label>
            </div>
            <button className="btn primary">Apply dates</button>
          </form>
        </Dialog>
      )}
    </>
  );
}
export function FilterDropdown({
  label,
  value,
  options,
  change,
}: {
  label: string;
  value: string;
  options: (string | readonly [string, string])[];
  change: (value: string) => void;
}) {
  return (
    <span className="selectWrap">
      <select aria-label={label} value={value} onChange={(e) => change(e.target.value)}>
        {options.map((o) =>
          typeof o === 'string' ? (
            <option key={o} value={o}>
              {title(o)}
            </option>
          ) : (
            <option key={o[0]} value={o[0]}>
              {o[1]}
            </option>
          ),
        )}
      </select>
      <ChevronDown />
    </span>
  );
}
export function MerchantSelector({ onChange }: { onChange?: () => void } = {}) {
  const { dates, change, merchants } = useSpace();
  return (
    <FilterDropdown
      label="Merchant"
      options={[['', 'All merchants'], ...merchants.map((m) => [m.code, m.displayName] as const)]}
      value={dates.merchant}
      change={(merchant) => {
        change({ merchant });
        onChange?.();
      }}
    />
  );
}
export function SyncButton() {
  const { scan, sync } = useSpace();
  return (
    <button
      className="btn primary"
      onClick={scan}
      title="Open a temporary Chrome window and scan Zepto orders"
    >
      <RefreshCw className={sync?.state === 'running' ? 'spin' : ''} />
      {sync?.state === 'running' ? 'Importing…' : 'Sync Zepto'}
    </button>
  );
}
export function PageHeader({
  heading,
  children,
  subtitle,
  sync = false,
  date = true,
}: {
  heading: string;
  children?: ReactNode;
  subtitle?: ReactNode;
  sync?: boolean;
  date?: boolean;
}) {
  return (
    <header className="pageHead">
      <div>
        <h1>{heading}</h1>
        {subtitle && <div className="sub">{subtitle}</div>}
      </div>
      <div className="flexrow wrap">
        {date && <DateRangePicker />}
        {sync && <SyncButton />}
        {children}
      </div>
    </header>
  );
}
export function SearchInput({
  value,
  change,
  placeholder,
}: {
  value: string;
  change: (s: string) => void;
  placeholder: string;
}) {
  return (
    <div className="search">
      <Search />
      <input
        type="search"
        value={value}
        onChange={(e) => change(e.target.value)}
        maxLength={120}
        aria-label={placeholder}
        placeholder={placeholder}
      />
    </div>
  );
}
export function Pager({
  data,
  change,
}: {
  data: Pick<Page<unknown>, 'page' | 'pages'>;
  change: (n: number) => void;
}) {
  return (
    <div className="pager">
      <button
        className="iconBtn"
        aria-label="Previous page"
        disabled={data.page <= 1}
        onClick={() => change(data.page - 1)}
      >
        <ChevronLeft />
      </button>
      Page {data.page} of {data.pages}
      <button
        className="iconBtn"
        aria-label="Next page"
        disabled={data.page >= data.pages}
        onClick={() => change(data.page + 1)}
      >
        <ChevronRight />
      </button>
    </div>
  );
}
export function DataTable({ headers, children }: { headers: string[]; children: ReactNode }) {
  return (
    <div className="scroll">
      <table>
        <thead>
          <tr>
            {headers.map((h) => (
              <th key={h}>{h}</th>
            ))}
          </tr>
        </thead>
        <tbody>{children}</tbody>
      </table>
    </div>
  );
}
export function ChartCard({
  heading,
  action,
  children,
}: {
  heading: string;
  action?: ReactNode;
  children: ReactNode;
}) {
  return (
    <section className="panel chartCard">
      <div className="between">
        <h2>{heading}</h2>
        {action}
      </div>
      {children}
    </section>
  );
}
const localTime = new Intl.DateTimeFormat('en-GB', { timeZone: ZONE, timeStyle: 'medium' });
export function OrderDate({
  order,
  year = false,
}: {
  order: Pick<OrderCard, 'placedAt' | 'status' | 'fulfilmentStatus' | 'paidByInvoice'>;
  year?: boolean;
}) {
  // Date-only imports store local midnight. Keep explicit times on verified orders.
  const dateOnly =
    (order.paidByInvoice || (order.status === 'UNKNOWN' && order.fulfilmentStatus === 'UNKNOWN')) &&
    localTime.format(new Date(order.placedAt)) === '00:00:00';
  return <span>{stamp(order.placedAt, !dateOnly, year)}</span>;
}
export function OrderStatusBadge({
  status,
  fulfilmentStatus,
  paidByInvoice,
}: {
  status: string;
  fulfilmentStatus: string;
  paidByInvoice?: boolean;
}) {
  const value =
    status === 'CANCELLED' || fulfilmentStatus === 'UNKNOWN' ? status : fulfilmentStatus;
  if (!hasKnownOrderStatus({ status, fulfilmentStatus }))
    return (
      <span className="tag" title="Order status unavailable">
        Unverified
      </span>
    );
  return (
    <span
      className={'tag ' + (value === 'DELIVERED' ? 'good' : value === 'CANCELLED' ? '' : 'amber')}
    >
      {paidByInvoice && value === 'DELIVERED' ? 'Delivered · Paid' : title(value)}
    </span>
  );
}
export function RefundStatusBadge({ status }: { status: string }) {
  return (
    <span className={'tag ' + (status === 'COMPLETED' ? 'good' : 'amber')}>
      {status === 'PENDING' ? 'Refund pending' : title(status)}
    </span>
  );
}
export const Zepto = () => (
  <span className="zepto" title="Zepto">
    Z
  </span>
);
