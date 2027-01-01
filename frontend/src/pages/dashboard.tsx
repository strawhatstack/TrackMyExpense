import { useState } from 'react';
import { Link } from 'react-router-dom';
import { ChartColumn, ShoppingBag, Package, Upload } from 'lucide-react';
import type { Dashboard } from '@trackmyexpense/shared';
import { useSpace, money, shortMonth, stamp, useData } from '@/lib/api';
import {
  PageHeader,
  Results,
  ChartCard,
  FilterDropdown,
  EmptyState,
  OrderDate,
  OrderStatusBadge,
  ProductThumbnail,
  Zepto,
} from '@/components/common';
import { Donut, Trend } from '@/components/charts';
import { Illustration, type Art } from '@/components/art';

function MetricCard({
  kind,
  name,
  value,
  to,
}: {
  kind: Art;
  name: string;
  value: string;
  to: string;
}) {
  return (
    <Link to={to} className={'metric ' + kind}>
      <div>
        {name}
        <b className={value.length > 8 ? 'long' : ''}>{value}</b>
      </div>
      <Illustration kind={kind} />
    </Link>
  );
}
function ReviewNotice({ data: d }: { data: Dashboard }) {
  if (!d.unresolved) return null;
  const count = (n: number) => n + (n === 1 ? ' order' : ' orders');
  const discrepancies = d.unresolved - d.awaitingDelivery - d.missingAmounts;
  const reasons = [
    d.awaitingDelivery && count(d.awaitingDelivery) + ' awaiting delivery details',
    d.missingAmounts && count(d.missingAmounts) + ' missing a delivered amount',
    discrepancies && count(discrepancies) + ' with discrepancies',
  ].filter(Boolean);
  return (
    <Link className="warn" to={'/orders/' + d.firstReviewId}>
      {reasons.join(' · ')}. {d.unresolved === 1 ? 'View order' : 'View first order'}
    </Link>
  );
}
function Analytics({ data: d }: { data: Dashboard }) {
  const { dates } = useSpace();
  const fields = [
    ['Discounts', money(d.discounts)],
    ['Charges & fees', money(d.charges)],
    ['Reward activity', d.rewards.join(' · ') || '—'],
    ['Unique products', d.products],
    ['Previous month', money(d.previous)],
    ['Recorded payments', money(d.paid)],
    ['Confirmed cash outflow', money(d.cash)],
  ];
  return (
    <section className="panel stack">
      <h2>Spending details</h2>
      <div className="figures">
        {fields.map(([k, v]) => (
          <div key={k}>
            {k}
            <b>{v}</b>
          </div>
        ))}
      </div>
      <p className="muted">
        Spending and payments include known amounts only. Recorded payments include paid invoices.
        Confirmed cash outflow deducts confirmed refunds from verified payments. The previous month
        precedes {stamp(dates.from, false, true)}. A dash means the value is unknown or unavailable.
      </p>
    </section>
  );
}
export default function DashboardPage() {
  const { dates, lastSync, open } = useSpace(),
    [choice, set] = useState<string>();
  const days = (Date.parse(dates.to) - Date.parse(dates.from)) / 86400000 + 1;
  const interval = choice ?? (days > 62 ? 'monthly' : 'daily');
  const query = useData<Dashboard>('dashboard', { ...dates, interval });

  return (
    <>
      <PageHeader
        heading="Dashboard"
        sync
        subtitle={
          <>
            {lastSync ? 'Last synced ' + stamp(lastSync, true, true) : 'No imports yet'}
            <button className="link importLink" onClick={open}>
              <Upload /> Import documents
            </button>
          </>
        }
      />
      <Results query={query}>
        {(d) => (
          <div className="dashboard stack">
            <div className="metricGrid">
              <MetricCard name="Total spent" value={money(d.spent)} kind="wallet" to="/orders" />
              <MetricCard
                name="Delivered orders"
                value={String(d.delivered)}
                kind="parcel"
                to="/orders?status=ARRIVED"
              />
              <MetricCard
                name="Average order"
                value={money(d.average)}
                kind="receipt"
                to="/orders"
              />
              <MetricCard
                name="Pending refunds"
                value={
                  d.pendingCount
                    ? d.pending == null
                      ? d.pendingCount + ' pending'
                      : money(d.pending)
                    : 'None recorded'
                }
                kind="refund"
                to="/orders?refund=PENDING"
              />
            </div>
            <ReviewNotice data={d} />
            <div className="upper">
              <ChartCard
                heading={interval[0]!.toUpperCase() + interval.slice(1) + ' spending'}
                action={
                  <FilterDropdown
                    label="Interval"
                    options={['daily', 'weekly', 'monthly']}
                    value={interval}
                    change={set}
                  />
                }
              >
                {d.orderCount && d.spent != null && d.delivered ? (
                  <>
                    <Trend points={d.series} />
                    {interval === 'monthly' && d.series.length <= 6 && (
                      <div className={d.series.length > 4 ? 'trio' : 'between wrap'}>
                        {d.series.map(({ label, amount, orders }) => (
                          <small key={label}>
                            {shortMonth(label)}{' '}
                            <b>{orders ? money(amount) : 'No purchases saved'}</b>
                          </small>
                        ))}
                      </div>
                    )}
                  </>
                ) : (
                  <EmptyState heading="No spending to chart" icon={ChartColumn} action>
                    Import your Zepto orders to see spending over time.
                  </EmptyState>
                )}
              </ChartCard>
              <ChartCard heading="Spending by category">
                <Donut rows={d.categories} amount={d.spent} />
              </ChartCard>
            </div>
            <div className="pair recent">
              <ChartCard
                heading="Recent orders"
                action={
                  <Link className="link" to="/orders">
                    View all
                  </Link>
                }
              >
                {d.recent.length ? (
                  d.recent.map((o) => (
                    <Link className="entry" key={o.id} to={'/orders/' + o.id}>
                      <Zepto />
                      <OrderDate order={o} />
                      <OrderStatusBadge {...o} />
                      <b>{money(o.listedPaise)}</b>
                    </Link>
                  ))
                ) : (
                  <EmptyState icon={ShoppingBag} heading="No recent orders" tone="peach">
                    Orders with a known status will appear here.
                  </EmptyState>
                )}
              </ChartCard>
              <ChartCard
                heading="Most purchased"
                action={
                  <Link className="link" to="/products">
                    View all
                  </Link>
                }
              >
                {d.frequent.length ? (
                  d.frequent.map((p) => (
                    <Link className="entry" key={p.id} to={'/products/' + p.id}>
                      <ProductThumbnail name={p.name} productId={p.iconProductId} />
                      <strong>{p.name}</strong>
                      <span>
                        {p.orders} {p.orders === 1 ? 'order' : 'orders'}
                      </span>
                    </Link>
                  ))
                ) : (
                  <EmptyState icon={Package} heading="No products yet" tone="pink">
                    See which items you buy most often.
                  </EmptyState>
                )}
              </ChartCard>
            </div>
            <Analytics data={d} />
          </div>
        )}
      </Results>
    </>
  );
}
