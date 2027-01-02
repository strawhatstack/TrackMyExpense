import { useState, useDeferredValue } from 'react';
import { useParams, useNavigate, Link } from 'react-router-dom';
import { ChevronRight, Package, Coins, ShoppingCart, Tag, ExternalLink } from 'lucide-react';
import type { Page, ProductDetail, Ranked } from '@trackmyexpense/shared';
import { useData, useSpace, money, stamp } from '@/lib/api';
import {
  ChartCard,
  PageHeader,
  Results,
  EmptyState,
  DataTable,
  FilterDropdown,
  ProductThumbnail,
  SearchInput,
  Pager,
} from '@/components/common';
import { Trend } from '@/components/charts';
import { Correction } from '@/components/correction';
import { ProductIconButton } from '@/components/productIconEditor';

function ProductView({ id }: { id: string }) {
  const { dates, categories } = useSpace();
  const [page, change] = useState(1),
    [unit, choose] = useState(''),
    [chart, show] = useState('price');
  const query = useData<ProductDetail>('products/' + encodeURIComponent(id), {
    ...dates,
    page,
    limit: 12,
  });
  return (
    <Results query={query}>
      {(d) => {
        const u = d.units.find((v) => v.unit === unit) ?? d.units[0];
        const current = u ? chart : 'monthly',
          points =
            current === 'price' ? u!.prices : current === 'quantity' ? u!.quantities : d.monthly;
        const metrics = [
          ['Purchases', d.orders],
          ['Brands', d.brands || '—'],
          ['First purchase', stamp(d.first, false, true)],
          ['Latest purchase', stamp(d.last, false, true)],
          ['Frequency', d.frequency],
          ['Low / high', u ? money(u.min) + ' / ' + money(u.max) : '—'],
        ];
        return (
          <div className="stack">
            <section className="panel stack">
              <div className="flexrow wrap">
                <h2>{d.name}</h2>
                <ProductIconButton
                  products={d.products}
                  family={id.startsWith('family-') ? { id, name: d.name } : undefined}
                />
                <Link className="pill" to={'/categories/' + d.categoryId}>
                  {categories.find((c) => c.id === d.categoryId)?.displayName ?? 'Unclassified'}
                </Link>
                {d.units.length > 1 && (
                  <FilterDropdown
                    label="Measurement"
                    value={u!.unit}
                    change={choose}
                    options={d.units.map((x) => [x.unit, x.unit] as const)}
                  />
                )}
              </div>
              <div className="productHero">
                <div className="productInfo">
                  <ProductThumbnail
                    name={d.name}
                    productId={id}
                    fallbackProductId={d.products.length === 1 ? d.products[0]?.id : undefined}
                  />
                  <div className="stack">
                    <div className="stat">
                      <Coins />
                      <span>
                        <b>{money(d.amount)}</b>Spent
                      </span>
                    </div>
                    <div className="stat">
                      <ShoppingCart />
                      <span>
                        <b>{u?.quantity ?? '—'}</b>Purchased
                      </span>
                    </div>
                    <div className="stat">
                      <Tag />
                      <span>
                        <b>{money(u?.average)}</b>Per {u?.unit ?? 'unit'}
                      </span>
                    </div>
                  </div>
                </div>
                <div className="stack">
                  <FilterDropdown
                    label="History chart"
                    options={
                      u
                        ? [
                            ['price', 'Price per ' + u.unit],
                            ['monthly', 'Monthly spend'],
                            ['quantity', 'Quantity in ' + u.unit],
                          ]
                        : [['monthly', 'Monthly spend']]
                    }
                    value={current}
                    change={show}
                  />
                  {points.length ? (
                    <Trend
                      points={points}
                      unit={current === 'quantity' ? u?.unit : undefined}
                      area={current === 'price'}
                    />
                  ) : (
                    <p>No eligible measurements.</p>
                  )}
                </div>
              </div>
              <div className="figures">
                {metrics.map(([k, v]) => (
                  <div key={k}>
                    {k}
                    <b>{v}</b>
                  </div>
                ))}
              </div>
              {!!d.unknown && (
                <p className="muted">
                  {d.unknown} lines with unknown quantities or prices. Unit prices use only
                  compatible, fully priced quantities.
                </p>
              )}
            </section>
            <ChartCard heading={'Purchase history (' + d.history.total + ')'}>
              <DataTable headers={['Product', 'Date', 'Pack', 'Quantity', 'Amount']}>
                {d.history.rows.map((r) => (
                  <tr key={r.id}>
                    <td>
                      <Link className="flexrow" to={'/products/' + r.productId}>
                        <ProductThumbnail name={r.name} productId={r.productId} />
                        <div>
                          <b>{r.name}</b>
                          <small>{r.brand}</small>
                        </div>
                      </Link>
                    </td>
                    <td>
                      <Link className="link" to={'/orders/' + r.orderId}>
                        {stamp(r.date)}
                      </Link>
                      {r.link && (
                        <a
                          className="link"
                          aria-label="Original order"
                          href={r.link}
                          rel="noreferrer"
                          target="_blank"
                        >
                          <ExternalLink />
                        </a>
                      )}
                    </td>
                    <td>{r.pack ?? '—'}</td>
                    <td>
                      {r.quantity ?? '—'}
                      <small>
                        {r.packs ?? '—'} {r.packs === 1 ? 'pack' : 'packs'}
                      </small>
                    </td>
                    <td>
                      <b>{money(r.amount)}</b>
                      <small>
                        {money(r.unitPrice)}
                        {r.unit && ' / ' + r.unit}
                      </small>
                    </td>
                  </tr>
                ))}
              </DataTable>
              {d.history.pages > 1 && <Pager data={d.history} change={change} />}
            </ChartCard>
            <section className="panel stack">
              <h2>Review classification</h2>
              {d.products.map((p) => (
                <details key={[p.id, p.categoryId, p.family, p.brand].join('.')}>
                  <summary>{p.name}</summary>
                  <Correction item={p} />
                </details>
              ))}
            </section>
          </div>
        );
      }}
    </Results>
  );
}
export default function Products() {
  const { id } = useParams(),
    navigate = useNavigate(),
    { dates } = useSpace();
  const [mode, setMode] = useState('product-families'),
    [text, setText] = useState(''),
    [page, setPage] = useState(1);
  const query = useData<Page<Ranked>>(mode, {
    ...dates,
    page,
    q: useDeferredValue(text),
    limit: 10,
  });
  const selected = id ?? query.data?.rows[0]?.id;
  function change(value: number) {
    setPage(value);
    if (id) navigate('/products', { replace: true });
  }
  const families = mode === 'product-families';
  return (
    <>
      <PageHeader heading="Products" />
      <div className="split products">
        <section className="panel listPanel stack">
          <h2>
            {families ? 'Product families' : 'Products'} ({query.data?.total ?? '…'})
          </h2>
          <SearchInput
            value={text}
            change={(v) => {
              setText(v);
              change(1);
            }}
            placeholder={families ? 'Search product families' : 'Search products'}
          />
          <div className="switcher">
            {['product-families', 'products'].map((v, i) => (
              <button
                className={v === mode ? 'chosen' : ''}
                key={v}
                onClick={() => {
                  setMode(v);
                  setText('');
                  change(1);
                }}
              >
                {i ? 'Individual' : 'Families'}
              </button>
            ))}
          </div>
          <Results query={query}>
            {(list) => (
              <div>
                {!list.total && (
                  <EmptyState heading="No products found" action icon={Package}>
                    Products appear after delivery is recorded.
                  </EmptyState>
                )}
                {list.rows.map((p) => (
                  <Link
                    key={p.id}
                    className={'selectable productRow ' + (selected === p.id ? 'selected' : '')}
                    to={'/products/' + p.id}
                  >
                    <ProductThumbnail
                      name={p.name}
                      productId={p.id}
                      fallbackProductId={p.iconProductId}
                    />
                    <strong>{p.name}</strong>
                    <ChevronRight />
                  </Link>
                ))}
                {list.pages > 1 && <Pager data={list} change={change} />}
              </div>
            )}
          </Results>
        </section>
        {selected ? (
          <ProductView id={selected} key={selected} />
        ) : (
          <section className="panel">
            <EmptyState heading="Product insights" icon={Tag} tone="mint">
              Choose a product to explore prices, quantities and purchase history.
            </EmptyState>
          </section>
        )}
      </div>
    </>
  );
}
