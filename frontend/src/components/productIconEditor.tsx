import { useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import { ImagePlus, RotateCcw, Upload } from 'lucide-react';
import {
  PRODUCT_ICON_PREFIX,
  PRODUCT_ICON_SIZE,
  productEmojiSchema,
  type ProductCard,
  type ProductIconSetting,
} from '@trackmyexpense/shared';
import { client, describe, request, useData, useSpace } from '@/lib/api';
import { Dialog, FilterDropdown, Results } from '@/components/common';
import { IconPreview, productIconPath } from '@/components/productThumbnail';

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
const formats = ['image/png', 'image/jpeg', 'image/webp'];

async function thumbnail(file: File) {
  if (!formats.includes(file.type) || file.size > 5 * 1024 * 1024)
    throw new Error('Choose a PNG, JPEG or WebP image up to 5 MB.');
  const bitmap = await createImageBitmap(file).catch(() => {
    throw new Error('This image could not be opened. Try another file.');
  });
  try {
    const size = PRODUCT_ICON_SIZE;
    const canvas = document.createElement('canvas');
    canvas.width = canvas.height = size;
    const ctx = canvas.getContext('2d');
    if (!ctx) throw new Error('This browser could not create an icon.');
    const scale = size / Math.max(bitmap.width, bitmap.height);
    const w = bitmap.width * scale,
      h = bitmap.height * scale;
    ctx.imageSmoothingQuality = 'high';
    ctx.drawImage(bitmap, (size - w) / 2, (size - h) / 2, w, h);
    return canvas.toDataURL('image/png');
  } finally {
    bitmap.close();
  }
}

export function ProductIconButton({ products }: { products: ProductCard[] }) {
  const [selected, select] = useState<string>();
  const product = products.find((p) => p.id === selected);
  const [busy, setBusy] = useState(false);
  const close = () => select(undefined);
  if (!products.length) return null;
  return (
    <>
      <button
        type="button"
        className="link editProductIcon"
        onClick={() => select(products[0]!.id)}
      >
        <ImagePlus /> Edit icon
      </button>
      {product &&
        createPortal(
          <Dialog
            heading="Product icon"
            close={() => {
              if (!busy) close();
            }}
          >
            {products.length > 1 && (
              <fieldset disabled={busy}>
                <label>
                  Choose a product in this family
                  <FilterDropdown
                    label="Product"
                    value={product.id}
                    change={select}
                    options={products.map(
                      (p) => [p.id, [p.name, p.variant].filter(Boolean).join(' · ')] as const,
                    )}
                  />
                </label>
                <small>Only this product changes. The family keeps its automatic icon.</small>
              </fieldset>
            )}
            <IconEditor
              key={product.id}
              product={product}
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
  product,
  busy,
  setBusy,
  close,
}: {
  product: ProductCard;
  busy: boolean;
  setBusy: (busy: boolean) => void;
  close: () => void;
}) {
  const { preferences, toast } = useSpace();
  const path = productIconPath(product.id);
  const query = useData<ProductIconSetting>(path);
  const [draft, setDraft] = useState<string | null>();
  const [error, setError] = useState('');
  const input = useRef<HTMLInputElement>(null);
  function choose(value: string | null) {
    setDraft(value);
    setError('');
  }
  async function upload(file: File) {
    setBusy(true);
    try {
      choose(await thumbnail(file));
    } catch (e) {
      setError(describe(e));
    } finally {
      setBusy(false);
    }
  }
  async function save(icon: string | null) {
    setBusy(true);
    try {
      const result = await request<ProductIconSetting>(path, { icon }, 'PATCH');
      client.setQueryData([path, {}], result);
      await client.invalidateQueries({ queryKey: ['settings'] });
      toast(icon ? 'Product icon saved.' : 'Automatic icon restored.');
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
              <IconPreview name={product.name} icon={valid ? value : icon} />
              <div>
                <h3>{product.name}</h3>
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
            <div>
              <input
                type="file"
                ref={input}
                hidden
                accept={formats.join(',')}
                onChange={(e) => {
                  const file = e.target.files?.[0];
                  e.target.value = '';
                  if (file) void upload(file);
                }}
              />
              <div className="between wrap">
                <button
                  type="button"
                  className="btn soft"
                  disabled={busy}
                  onClick={() => input.current?.click()}
                >
                  <Upload /> Upload image
                </button>
                <button
                  type="button"
                  className="link"
                  disabled={busy || value === null}
                  onClick={() => choose(null)}
                >
                  <RotateCcw /> Use automatic icon
                </button>
              </div>
              <small>PNG, JPEG or WebP up to 5 MB. Only a small thumbnail is saved locally.</small>
            </div>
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
