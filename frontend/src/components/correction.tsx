import type { ProductCard } from '@trackmyexpense/shared';
import { useState } from 'react';
import { request, refresh, useSpace, describe } from '@/lib/api';
import { FilterDropdown, ProductThumbnail } from './common';
import { CategoryEditor } from '@/components/categoryEditor';
import { ProductIconButton } from '@/components/productIconEditor';

export function Correction({ item }: { item: ProductCard }) {
  const { categories, preferences, toast, queue } = useSpace();
  const [categoryId, set] = useState(item.categoryId === 'unclassified' ? '' : item.categoryId),
    [creating, setCreating] = useState(false),
    [busy, wait] = useState(false);
  return (
    <>
      <form
        className="stack review"
        onSubmit={async (e) => {
          e.preventDefault();
          const f = new FormData(e.currentTarget);
          if (!categoryId) {
            toast('Choose a category.');
            return;
          }
          wait(true);
          try {
            await request('classifications', {
              categoryId,
              productId: item.id,
              brand: f.get('brand') || null,
              family: f.get('family') || null,
              remember: f.has('remember'),
            });
            toast('Correction saved. Automatic classification will keep it.');
            await refresh();
          } catch (e) {
            toast(describe(e));
          } finally {
            wait(false);
          }
        }}
      >
        <div className="flexrow">
          <ProductThumbnail name={item.name} productId={item.id} />
          <div>
            <h3>{item.name}</h3>
            <small>
              {[
                item.type,
                item.variant,
                item.promotional ? 'Promotional' : '',
                item.manual ? 'Manual override' : '',
              ]
                .filter(Boolean)
                .join(' · ')}
            </small>
          </div>
          <ProductIconButton products={[item]} />
        </div>
        <div className="trio">
          <label>
            Category
            <FilterDropdown
              value={categoryId}
              change={(value) => {
                if (value === '+new') setCreating(true);
                else set(value);
              }}
              label="Category"
              options={[
                ['', 'Choose…'],
                ['+new', '+ New category…'],
                ...categories.filter((c) => c.active).map((c) => [c.id, c.displayName] as const),
              ]}
            />
          </label>
          <label>
            Family
            <input
              name="family"
              defaultValue={item.family ?? ''}
              placeholder="Optional"
              maxLength={70}
            />
          </label>
          <label>
            Brand
            <input
              name="brand"
              defaultValue={item.brand ?? ''}
              placeholder="Optional"
              maxLength={70}
            />
          </label>
        </div>
        <label className="check">
          <input name="remember" type="checkbox" defaultChecked={preferences.remember} />
          Remember for future purchases
        </label>
        <div className="between wrap">
          {!item.manual && (
            <button type="button" onClick={() => queue('selected', [item.id])} className="link">
              Reclassify with AI
            </button>
          )}
          <button className="btn primary" disabled={busy}>
            Save classification
          </button>
        </div>
      </form>
      {creating && (
        <CategoryEditor
          close={() => setCreating(false)}
          onSaved={(id) => {
            set(id);
            toast('Category created. Save classification to apply it to this product.');
          }}
        />
      )}
    </>
  );
}
