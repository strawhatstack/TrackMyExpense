import { useState } from 'react';
import { createPortal } from 'react-dom';
import { ImagePlus } from 'lucide-react';
import {
  PRODUCT_ICON_PREFIX,
  productEmojiSchema,
  type ProductCard,
  type ProductIconSetting,
} from '@trackmyexpense/shared';
import { client, describe, request, useData, useSpace } from '@/lib/api';
import { Dialog, FilterDropdown, Results } from '@/components/common';
import { IconUpload } from '@/components/iconUpload';
import { IconPreview, SavedIcon, productIconPath } from '@/components/productThumbnail';

const choices = [
  '🍎',
  '🍌',
  '🥑',
  '🥕',
  '🥦',
  '🧅',
  '🥥',
  '🍋',
  '🥛',
  '🥚',
  '🧀',
  '🍞',
  '🍚',
  '🍗',
  '🐟',
  '🥜',
  '🍪',
  '🍿',
  '🍫',
  '🍦',
  '☕',
  '🥤',
  '🧼',
  '🧴',
];
type IconTarget = Pick<ProductCard, 'id' | 'name'>;

export function ProductIconButton({
  products,
  family,
}: {
  products: ProductCard[];
  family?: IconTarget;
}) {
  const [selected, select] = useState<string>();
  const isFamily = !!family && selected === family.id;
  const target = isFamily ? family : products.find((p) => p.id === selected);
  const [busy, setBusy] = useState(false);
  const close = () => select(undefined);
  if (!products.length) return null;
  return (
    <>
      <button
        type="button"
        className="link editProductIcon"
        onClick={() => select(family?.id ?? products[0]!.id)}
      >
        <ImagePlus /> {family ? 'Edit family icon' : 'Edit icon'}
      </button>
      {target &&
        createPortal(
          <Dialog
            heading={isFamily ? 'Family icon' : 'Product icon'}
            close={() => {
              if (!busy) close();
            }}
          >
            {family && (
              <fieldset disabled={busy}>
                <label>
                  Apply to
                  <FilterDropdown
                    label="Apply to"
                    value={target.id}
                    change={select}
                    options={[
                      [family.id, 'Family · ' + family.name],
                      ...products.map(
                        (p) => [p.id, [p.name, p.variant].filter(Boolean).join(' · ')] as const,
                      ),
                    ]}
                  />
                </label>
                <small>Family and individual product icons are saved separately.</small>
              </fieldset>
            )}
            <IconEditor
              key={target.id}
              target={target}
              fallbackProductId={isFamily && products.length === 1 ? products[0]?.id : undefined}
              busy={busy}
              setBusy={setBusy}
              close={close}
            />
          </Dialog>,
          document.body,
        )}
    </>
  );
}

function IconEditor({
  target,
  fallbackProductId,
  busy,
  setBusy,
  close,
}: {
  target: IconTarget;
  fallbackProductId?: string;
  busy: boolean;
  setBusy: (busy: boolean) => void;
  close: () => void;
}) {
  const { preferences, toast } = useSpace();
  const path = productIconPath(target.id);
  const query = useData<ProductIconSetting>(path);
  const [draft, setDraft] = useState<string | null>();
  const [error, setError] = useState('');
  function choose(value: string | null) {
    setDraft(value);
    setError('');
  }
  async function save(icon: string | null) {
    setBusy(true);
    try {
      const result = await request<ProductIconSetting>(path, { icon }, 'PATCH');
      client.setQueryData([path, {}], result);
      await client.invalidateQueries({ queryKey: ['settings'] });
      toast(icon ? 'Icon saved.' : 'Automatic icon restored.');
      close();
    } catch (e) {
      setError(describe(e));
    } finally {
      setBusy(false);
    }
  }
  return (
    <Results query={query}>
      {({ icon }) => {
        const value = draft === undefined ? icon : draft;
        const image = value?.startsWith(PRODUCT_ICON_PREFIX);
        const valid = value === null || image || productEmojiSchema.safeParse(value).success;
        return (
          <div className="stack">
            <div className="flexrow iconPreview">
              {value === null && fallbackProductId ? (
                <SavedIcon name={target.name} productId={fallbackProductId} />
              ) : (
                <IconPreview name={target.name} icon={valid ? value : icon} />
              )}
              <div>
                <h3>{target.name}</h3>
                <small>
                  {value === null ? 'Automatic icon' : image ? 'Custom image' : 'Custom emoji'}
                </small>
              </div>
            </div>
            {!preferences.thumbnails && (
              <p className="warn">
                Turn on Product thumbnails in Settings to see icons outside this preview.
              </p>
            )}
            <div className="iconChoices" role="group" aria-label="Choose an emoji">
              {choices.map((emoji) => (
                <button
                  key={emoji}
                  type="button"
                  className="iconBtn"
                  disabled={busy}
                  aria-pressed={value === emoji}
                  onClick={() => choose(emoji)}
                >
                  {emoji}
                </button>
              ))}
            </div>
            <label>
              Custom emoji
              <input
                value={image ? '' : (value ?? '')}
                aria-invalid={!valid}
                disabled={busy}
                maxLength={48}
                onFocus={(event) => event.currentTarget.select()}
                placeholder="Type or paste one emoji"
                onChange={(e) => choose(e.target.value)}
              />
            </label>
            {!valid && <small role="alert">Choose a single emoji or use the automatic icon.</small>}
            <IconUpload
              value={value}
              change={choose}
              busy={busy}
              setBusy={setBusy}
              resetLabel="Use automatic icon"
            />
            {error && (
              <p className="warn" role="alert">
                {error}
              </p>
            )}
            <div className="actions">
              <button type="button" className="btn" disabled={busy} onClick={close}>
                Cancel
              </button>
              <button
                type="button"
                className="btn primary"
                disabled={busy || !valid || value === icon}
                onClick={() => void save(value)}
              >
                Save icon
              </button>
            </div>
          </div>
        );
      }}
    </Results>
  );
}
