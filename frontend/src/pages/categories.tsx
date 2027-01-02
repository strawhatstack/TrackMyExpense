import { useState, useDeferredValue } from 'react';
import { Link, useParams, useNavigate } from 'react-router-dom';
import { Plus, ChevronRight, Pencil, Tags } from 'lucide-react';
import { type Ranked, type CategoryDetail, type Category, sumPaise } from '@trackmyexpense/shared';
import { useSpace, useData, money } from '@/lib/api';
import { CategoryIcon, CategoryEditor } from '@/components/categoryEditor';
import {
  Results,
  EmptyState,
  PageHeader,
  ProductThumbnail,
  FilterDropdown,
  SearchInput,
  Pager,
} from '@/components/common';
import { Correction } from '@/components/correction';
import { Donut } from '@/components/charts';

function Breakdown({ row, edit }: { row: Ranked; edit: (category: Category) => void }) {
  const { dates, categories } = useSpace(),
    cat = categories.find((c) => c.id === row.id);
  const [q, search] = useState(''),
    [page, change] = useState(1),
    [mode, set] = useState('families'),
    [focus, pick] = useState('');
  const query = useData<CategoryDetail>('categories/' + row.id, {
    ...dates,
    page,
    q: useDeferredValue(q),
    limit: 8,
  });
  return (
    <section className="panel stack">
      <div className="between wrap">
        <div className="flexrow">
          <CategoryIcon category={cat} />
          <div>
            <h2>{row.name}</h2>
            <strong className="big">{money(row.amount)}</strong>
          </div>
        </div>
        {cat && (
          <button className="btn outline" onClick={() => edit(cat)}>
            <Pencil />
            Edit category
          </button>
        )}
      </div>
      <Results query={query}>
        {(d) => {
          const product = d.products.rows.find((p) => p.id === focus) ?? d.products.rows[0];
          return (
            <>
              <div className="between wrap">
                <h2>{mode === 'families' ? 'Product families' : 'Products'}</h2>
                <FilterDropdown
                  label="Breakdown"
                  value={mode}
                  options={['families', 'products']}
                  change={set}
                />
              </div>
              {mode === 'families' && !d.families.length && (
                <EmptyState heading="No delivered purchases" icon={Tags}>
                  Family spending will appear here.
                </EmptyState>
              )}
              <div className="bars">
                {(mode === 'families' ? d.families : d.products.rows).map((r) => (
                  <Link key={r.id} className="breakdown" to={'/products/' + r.id}>
                    <ProductThumbnail
                      name={r.name}
                      productId={r.id}
                      fallbackProductId={'orders' in r ? r.iconProductId : undefined}
                    />
                    <strong>{r.name}</strong>
                    <span>
                      <i
                        style={{
                          width:
                            (row.amount && Number(row.amount)
                              ? Math.min(100, (Number(r.amount) / Number(row.amount)) * 100)
                              : 0) + '%',
                          background: row.colour,
                        }}
                      />
                    </span>
                    <b>{money(r.amount)}</b>
                  </Link>
                ))}
              </div>
              <h2>Review classification</h2>
              <p className="muted">All catalogue products · spending in the selected period</p>
              <SearchInput
                placeholder="Find a product to review"
                value={q}
                change={(v) => {
                  search(v);
                  change(1);
                }}
              />
              {product ? (
                <>
                  {d.products.rows.length > 1 && (
                    <FilterDropdown
                      label="Review product"
                      value={product.id}
                      change={pick}
                      options={d.products.rows.map((p) => [p.id, p.name] as const)}
                    />
                  )}
                  <Correction
                    key={[product.id, product.categoryId, product.family, product.brand].join('.')}
                    item={product}
                  />
                </>
              ) : cat && !q ? (
                <p className="muted">
                  To add a product, open{' '}
                  <Link className="link" to="/products">
                    Products
                  </Link>
                  , expand the item under <strong>Review classification</strong> and choose{' '}
                  {cat.displayName}. Then select <strong>Save classification</strong>.
                </p>
              ) : (
                <p>No matching products.</p>
              )}
              {d.products.pages > 1 && <Pager data={d.products} change={change} />}
            </>
          );
        }}
      </Results>
    </section>
  );
}
export default function Categories() {
  const { id } = useParams(),
    { dates, categories, toast } = useSpace(),
    navigate = useNavigate(),
    [dialog, open] = useState<Category | 'new'>();
  const query = useData<Ranked[]>('categories', dates);
  return (
    <>
      <PageHeader heading="Categories" sync>
        <button className="btn outline" onClick={() => open('new')}>
          <Plus /> New category
        </button>
      </PageHeader>
      {dialog && (
        <CategoryEditor
          cat={dialog === 'new' ? undefined : dialog}
          close={() => open(undefined)}
          onSaved={(categoryId) => {
            navigate(categoryId ? '/categories/' + categoryId : '/categories');
            toast(dialog === 'new' ? 'Category created.' : 'Categories updated.');
          }}
        />
      )}
      <Results query={query}>
        {(rows) => {
          const row = rows.find((c) => c.id === id) ?? rows[0]!;
          const total = sumPaise(rows.map((c) => (c.amount == null ? null : BigInt(c.amount))));
          return (
            <div className="split categories">
              <section className="panel listPanel stack">
                <h2>Spending by category</h2>
                <Donut rows={rows} amount={total?.toString() ?? null} />
                <div>
                  <Link to="/categories/unclassified" className="link">
                    Unclassified products
                  </Link>
                </div>
                <div>
                  {rows.map((c, i) => (
                    <Link
                      key={c.id}
                      to={'/categories/' + c.id}
                      className={'selectable productRow ' + (c.id === row.id ? 'selected' : '')}
                    >
                      <small>{i + 1}</small>
                      <CategoryIcon category={categories.find((x) => x.id === c.id)} />
                      <strong>
                        {c.name}
                        <small>{money(c.amount)}</small>
                      </strong>
                      <b>{c.share != null && total ? c.share + '%' : '—'}</b>
                      <ChevronRight />
                    </Link>
                  ))}
                </div>
              </section>
              <Breakdown key={row.id} row={row} edit={open} />
            </div>
          );
        }}
      </Results>
    </>
  );
}
