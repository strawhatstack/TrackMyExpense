import { useState, useDeferredValue } from 'react';
import { useParams, useNavigate, useSearchParams, Link, Navigate } from 'react-router-dom';
import { Box, ExternalLink, Info, SlidersHorizontal, ShoppingCart } from 'lucide-react';
import {
  parseINR,
  formatQuantity,
  hasKnownOrderStatus,
  sumPaise,
  type Money,
  type LineItem,
  type Page,
  type OrderCard,
  type OrderDetail,
} from '@trackmyexpense/shared';
import { useData, useSpace, money, stamp, title, refresh, request } from '@/lib/api';
import {
  PageHeader,
  Results,
  EmptyState,
  DataTable,
  ConfirmationDialog,
  FilterDropdown,
  ProductThumbnail,
  OrderDate,
  OrderStatusBadge,
  RefundStatusBadge,
  SearchInput,
  MerchantSelector,
  Pager,
  Zepto,
} from '@/components/common';

function Price({ line, unit, packs }: { line: Money; unit: Money; packs: number | null }) {
  if (unit == null) return money(line);
  if (line == null)
    return (
      <>
        {money(unit)}
        {packs !== 1 && <small>each</small>}
      </>
    );
  return (
    <>
      {money(line)}
      {(packs !== 1 || unit !== line) && <small>{money(unit)} each</small>}
    </>
  );
}

function OrderNote({ order }: { order: OrderDetail }) {
  const messages: string[] = [];
  if (!order.items.length)
    messages.push('Order summary only. Sync again to add item details when available.');
  if (order.fulfilmentStatus === 'PARTIAL') {
    const delivered = order.items.filter((i) => i.fulfilmentStatus === 'DELIVERED').length;
    if (delivered && delivered < order.items.length)
      messages.push(delivered + ' of ' + order.items.length + ' items delivered.');
    if (order.deliveredMerchandisePaise != null)
      messages.push(money(order.deliveredMerchandisePaise) + ' in delivered goods.');
  }
  if (order.confirmedRefundedPaise != null && order.refunds.some((r) => r.status === 'COMPLETED'))
    messages.push(money(order.confirmedRefundedPaise) + ' refunded.');
  if (order.refunds.some((r) => r.status === 'COMPLETED' && r.confirmedPaise == null))
    messages.push('Refund completed. The credited amount was not shown.');
  if (order.paidByInvoice) {
    messages.push('Paid by invoice · ' + money(order.confirmedPaidPaise) + '.');
  } else if (order.invoiceReview) {
    messages.push('Confirm full delivery to include this invoice in spending and mark it paid.');
  } else if (order.reviewReason === 'delivery') {
    messages.push(
      'Delivery is unconfirmed. Check the original order and sync again once delivered.',
    );
  } else if (order.reviewReason === 'amount') {
    messages.push(
      'The delivered amount is missing. Check the item prices and quantities against the original order.',
    );
  }
  const subtotal = order.merchandiseSubtotalPaise;
  const prices = order.items
    .filter((item) => !item.isFlyer)
    .map((item) => (item.linePurchasePaise == null ? null : BigInt(item.linePurchasePaise)));
  const lines = sumPaise(prices);
  if (prices.length && lines != null && subtotal != null && lines !== BigInt(subtotal)) {
    const difference = lines - BigInt(subtotal);
    const gap = money(String(difference < 0n ? -difference : difference));
    const direction = difference < 0n ? 'below' : 'above';
    messages.push(
      `Line prices total ${money(String(lines))}, ${gap} ${direction} the item subtotal of ${money(subtotal)}.`,
    );
  }
  if (order.differences.length)
    messages.push('Check discrepancies in ' + order.differences.map(title).join(', ') + '.');
  else if (order.reviewReason === 'reconciliation')
    messages.push(
      'A previous import flagged a discrepancy. Compare the saved items and amounts with the original order.',
    );
  if (!messages.length) return null;
  return (
    <p className={'orderNote' + (order.differences.length ? ' warn' : '')}>
      <Info aria-hidden /> <span>{messages.join(' ')}</span>
    </p>
  );
}

function InvoiceAction({ order }: { order: OrderDetail }) {
  const { toast, sync } = useSpace();
  const navigate = useNavigate();
  const [confirming, setConfirming] = useState(false);
  const review = order.invoiceReview;
  if (!review) return null;
  return (
    <div className="actions">
      <button
        className="btn primary small"
        disabled={sync?.state === 'running'}
        onClick={() => setConfirming(true)}
      >
        Confirm delivery
      </button>
      {confirming && (
        <ConfirmationDialog
          heading="Confirm full delivery"
          action="Mark delivered and paid"
          close={() => setConfirming(false)}
          submit={async () => {
            await request('orders/' + encodeURIComponent(order.id) + '/confirm-invoice', {
              version: review.version,
              delivered: true,
              acceptInvoicePayment: true,
            });
            await refresh();
            navigate('/orders/' + order.id, { replace: true });
            toast('Invoice marked delivered and paid. Dashboard and reports updated.');
          }}
        >
          <p>
            Confirm that you received every item on invoice <b>#{order.externalOrderId}</b>.
          </p>
          <p>
            TrackMyExpense will count <b>{money(order.merchandiseSubtotalPaise)}</b> in delivered
            spending and record <b>{money(order.listedPaise)}</b> as paid using the invoice.
          </p>
          {review.lineTotal !== order.merchandiseSubtotalPaise && (
            <p className="warn">
              Product prices add up to {money(review.lineTotal)}. The original prices will stay
              unchanged.
            </p>
          )}
          <p className="muted">Cancel if any item was missing, cancelled or refunded.</p>
        </ConfirmationDialog>
      )}
    </div>
  );
}

function OrderItems({ lines, hideStatus }: { lines: LineItem[]; hideStatus: boolean }) {
  const showMrp = lines.some((i) => i.lineMrpPaise != null || i.unitMrpPaise != null);
  return (
    <DataTable headers={['Product', 'Packs', ...(showMrp ? ['MRP'] : []), 'Line price']}>
      {lines.map((i) => {
        const [name, ...description] = i.productName.split(/\s*\|\s*/);
        return (
          <tr key={i.id}>
            <td>
              <div className="flexrow">
                <ProductThumbnail name={i.productName} productId={i.productId} />
                <div>
                  <b>{name}</b>
                  {description.length > 0 && <small>{description.join(' · ')}</small>}
                  <small>
                    {[
                      i.packText,
                      i.quantityText,
                      hideStatus
                        ? ''
                        : i.fulfilmentStatus === 'UNKNOWN'
                          ? 'Unverified'
                          : title(i.fulfilmentStatus),
                      i.isFree ? 'Free' : '',
                      i.isFlyer ? 'Flyer' : i.isPromotional ? 'Promotional' : '',
                    ]
                      .filter(Boolean)
                      .join(' · ')}
                  </small>
                  {i.discountPaise != null && <small>Discount {money(i.discountPaise)}</small>}
                </div>
              </div>
            </td>
            <td>
              {i.packsOrdered ?? '—'}
              {i.packsDelivered != null && <small>{i.packsDelivered} delivered</small>}
              {!!i.packsRefunded && <small>{i.packsRefunded} refunded</small>}
            </td>
            {showMrp && (
              <td>
                <Price line={i.lineMrpPaise} unit={i.unitMrpPaise} packs={i.packsOrdered} />
              </td>
            )}
            <td>
              <b>
                <Price line={i.linePurchasePaise} unit={i.unitPricePaise} packs={i.packsOrdered} />
              </b>
              {i.deliveredLinePaise != null && (
                <small>{money(i.deliveredLinePaise)} delivered</small>
              )}
            </td>
          </tr>
        );
      })}
    </DataTable>
  );
}

function Details({ id, reviewing }: { id: string; reviewing: boolean }) {
  const query = useData<OrderDetail>('orders/' + encodeURIComponent(id));
  return (
    <Results query={query}>
      {(o) => {
        // A bookmarked selection can predate the default visibility filter.
        if (!reviewing && !hasKnownOrderStatus(o)) return <Navigate to="/orders" replace />;
        const packs =
          o.items.length && o.items.every((item) => item.packsOrdered != null)
            ? o.items.reduce((sum, item) => sum + item.packsOrdered!, 0)
            : null;
        const allUnverified =
          o.fulfilmentStatus === 'UNKNOWN' &&
          o.items.every((item) => item.fulfilmentStatus === 'UNKNOWN');
        const groups = [
          ...o.shipments.map((s) => ({
            id: s.id,
            label:
              'Shipment ' +
              s.sequence +
              ' · ' +
              title(s.status) +
              (s.deliveryType ? ' · ' + s.deliveryType : '') +
              (s.deliveredAt ? ' · ' + stamp(s.deliveredAt, true) : ''),
          })),
          { id: null, label: o.shipments.length ? 'Shipment unknown' : 'Items' },
        ];
        const totals = [
          ['Item subtotal', o.merchandiseSubtotalPaise],
          ['Discounts', o.totalDiscountsPaise],
          ['Charges & fees', o.additionalChargesPaise],
          ['Reward redemption', o.redeemed],
          ['Listed order total', o.listedPaise],
          ['Delivered merchandise', o.deliveredMerchandisePaise],
          ['Confirmed payments', o.confirmedPaidPaise],
          ['Refunds pending', o.expectedRefundPaise],
          ['Refunds confirmed', o.confirmedRefundedPaise],
          ['Confirmed cash outflow', o.net],
        ] as const;
        return (
          <div className="stack orderDetails">
            <header>
              <div className="between">
                <h2>Order #{o.externalOrderId}</h2>
                <OrderStatusBadge {...o} />
              </div>
              <div className="between wrap">
                <span className="muted">
                  {o.merchant.displayName} · <OrderDate order={o} year />
                  {packs != null && ' · ' + packs + (packs === 1 ? ' pack' : ' packs')}
                </span>
                {o.sourceUrl && (
                  <a href={o.sourceUrl} rel="noreferrer" target="_blank" className="link">
                    <ExternalLink /> View original order
                  </a>
                )}
              </div>
            </header>
            <OrderNote order={o} />
            <InvoiceAction key={o.id} order={o} />
            {groups.map((s) => {
              const lines = o.items.filter((i) => i.shipmentId === s.id);
              if (!lines.length && s.id === null) return null;
              return (
                <section key={s.label} className="orderItems" aria-label={s.label}>
                  {o.shipments.length > 0 && (
                    <h3 className="sectionBar">
                      <Box />
                      {s.label}
                    </h3>
                  )}
                  <OrderItems lines={lines} hideStatus={allUnverified} />
                </section>
              );
            })}
            <section>
              <h3>Expenditure breakdown</h3>
              {totals.map(([key, v]) => (
                <div className="line" key={key}>
                  {key}
                  <b>{money(v)}</b>
                </div>
              ))}
            </section>
            {o.adjustments.length > 0 && (
              <section>
                <h3>Adjustment details</h3>
                {o.adjustments.map((a) => (
                  <div key={a.id} className="line">
                    <div>
                      {title(a.type)}
                      {a.description && ' · ' + a.description}
                      <small>
                        {a.includedInMerchandise
                          ? 'Included in items'
                          : a.includedInOrderTotal
                            ? 'Included in total'
                            : 'Reported separately'}
                      </small>
                    </div>
                    {money(a.amountPaise)}
                  </div>
                ))}
              </section>
            )}
            <section>
              <h3>Payments & rewards</h3>
              {!o.payments.length && <p className="muted">No payment evidence.</p>}
              {o.payments.map((p) => (
                <div className="line" key={p.id}>
                  <div>
                    {o.paidByInvoice && p.source === 'MERCHANT_RECEIPT'
                      ? 'Paid by invoice'
                      : p.method === 'UNKNOWN'
                        ? title(p.status)
                        : title(p.method) + ' · ' + title(p.status)}
                    <small>
                      {[p.provider, title(p.source), p.paidAt && stamp(p.paidAt, true)]
                        .filter(Boolean)
                        .join(' · ')}
                    </small>
                  </div>
                  {money(p.amountPaise)}
                </div>
              ))}
              {o.rewards.map((r) => (
                <div key={r.id} className="line">
                  {title(r.direction)} ·{' '}
                  {formatQuantity({
                    unit: 'PCS',
                    dimension: 'COUNT',
                    micros: BigInt(r.quantityMicros),
                  }).replace(' pcs', '')}{' '}
                  {r.type}
                  <span>{money(r.equivalentPaise)}</span>
                </div>
              ))}
            </section>
            <section>
              <h3>Refunds</h3>
              {!o.refunds.length && <p className="muted">No refund records.</p>}
              {o.refunds.map((r) => (
                <div className="line wrap" key={r.id}>
                  <RefundStatusBadge status={r.status} />
                  <span>
                    {r.reason} {stamp(r.completedAt ?? r.initiatedAt)}
                  </span>
                  <div>
                    Expected {money(r.expectedPaise)}
                    <small>Confirmed {money(r.confirmedPaise)}</small>
                  </div>
                </div>
              ))}
            </section>
          </div>
        );
      }}
    </Results>
  );
}
export default function Orders() {
  const { id } = useParams(),
    [params] = useSearchParams(),
    status = params.get('status') ?? '',
    navigate = useNavigate(),
    { dates, toast } = useSpace();
  const [filters, set] = useState({
    refund: params.get('refund') ?? '',
    sort: 'latest',
    q: '',
    min: '',
    max: '',
    page: 1,
  });
  const [more, expand] = useState(!!filters.refund);
  const q = useDeferredValue(filters.q);
  const change = ({
    status: nextStatus = status,
    ...patch
  }: Partial<typeof filters> & { status?: string }) => {
    set((s) => ({ ...s, page: 1, ...patch }));
    if (id || nextStatus !== status) {
      const next = new URLSearchParams(params);
      if (nextStatus) next.set('status', nextStatus);
      else next.delete('status');
      navigate({ pathname: '/orders', search: next.toString() }, { replace: true });
    }
  };
  const query = useData<Page<OrderCard>>('orders', { ...dates, ...filters, status, q, limit: 12 });
  const selected = id ?? query.data?.rows[0]?.id;
  return (
    <>
      <PageHeader heading="Orders" sync />
      <div className="filters">
        <SearchInput
          placeholder="Search products or order ID"
          value={filters.q}
          change={(q) => change({ q })}
        />
        <FilterDropdown
          label="Status"
          value={status}
          change={(status) => change({ status })}
          options={[
            ['', 'Known status'],
            ['ARRIVED', 'With deliveries'],
            'DELIVERED',
            'PARTIAL',
            'OUT_OF_STOCK',
            'CANCELLED',
            'PENDING',
            'PLACED',
            'CONFIRMED',
            'COMPLETED',
            'IN_PROGRESS',
            ['UNKNOWN', 'Unverified'],
          ]}
        />
        <button className={'btn ' + (more ? 'soft' : '')} onClick={() => expand(!more)}>
          <SlidersHorizontal />
          More filters
        </button>
      </div>
      {more && (
        <form
          className="filters wrap"
          onSubmit={(e) => {
            e.preventDefault();
            const form = new FormData(e.currentTarget);
            try {
              const input = (key: string) =>
                  form.get(key) ? String(parseINR(String(form.get(key)))) : '',
                min = input('min'),
                max = input('max');
              if (min && max && BigInt(min) > BigInt(max)) throw Error();
              change({ min, max });
            } catch {
              toast('Check your rupee amount range.');
            }
          }}
        >
          <MerchantSelector onChange={() => change({})} />
          <FilterDropdown
            label="Refund"
            value={filters.refund}
            options={[
              ['', 'All refunds'],
              ['PENDING', 'Refund pending'],
              'EXPECTED',
              'INITIATED',
              'PROCESSING',
              'COMPLETED',
              'FAILED',
              'UNKNOWN',
            ]}
            change={(refund) => change({ refund })}
          />
          {(['min', 'max'] as const).map((k) => (
            <input
              key={k}
              aria-label={k + ' listed amount'}
              type="number"
              min="0"
              step=".01"
              name={k}
              placeholder={title(k) + ' ₹'}
              defaultValue={filters[k] ? Number(filters[k]) / 100 : ''}
            />
          ))}
          <button className="btn">Apply amount</button>
        </form>
      )}
      <div className="split orders">
        <section className="panel listPanel">
          <div className="between">
            <h2>Orders ({query.data?.total ?? '…'})</h2>
            <FilterDropdown
              label="Sort orders"
              options={['latest', 'oldest', 'highest', 'lowest']}
              value={filters.sort}
              change={(sort) => change({ sort })}
            />
          </div>
          <Results query={query}>
            {(list) => (
              <>
                {!list.rows.length && (
                  <EmptyState heading="No matching orders" action icon={ShoppingCart}>
                    Try another period or change the status filter.
                  </EmptyState>
                )}
                {list.rows.map((o) => (
                  <Link
                    key={o.id}
                    className={'orderRow selectable ' + (selected === o.id ? 'selected' : '')}
                    to={{ pathname: '/orders/' + o.id, search: params.toString() }}
                  >
                    <div className="between">
                      <span className="flexrow">
                        <Zepto />
                        <OrderDate order={o} />
                      </span>
                      <b>{money(o.listedPaise)}</b>
                    </div>
                    <div className="between">
                      <div className="orderThumbs">
                        {o.previews.slice(0, 3).map((n, i) => (
                          <ProductThumbnail name={n.name} productId={n.productId} key={i} />
                        ))}
                      </div>
                      <OrderStatusBadge {...o} />
                    </div>
                    {o.pending && <RefundStatusBadge status="PENDING" />}
                  </Link>
                ))}
                {list.pages > 1 && <Pager data={list} change={(page) => change({ page })} />}
              </>
            )}
          </Results>
        </section>
        <section className="panel">
          {selected ? (
            <Details id={selected} reviewing={status === 'UNKNOWN'} />
          ) : (
            <EmptyState icon={Box} heading="Order details" tone="peach">
              Select an order to see shipments, payments and refunds.
            </EmptyState>
          )}
        </section>
      </div>
    </>
  );
}
