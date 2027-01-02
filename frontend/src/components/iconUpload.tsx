import { useRef, useState } from 'react';
import { RotateCcw, Upload } from 'lucide-react';
import { PRODUCT_ICON_SIZE, PRODUCT_ICON_PREFIX } from '@trackmyexpense/shared';
import { describe } from '@/lib/api';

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

export function IconUpload({
  value,
  change,
  busy,
  setBusy,
  resetLabel,
}: {
  value: string | null;
  change: (icon: string | null) => void;
  busy: boolean;
  setBusy: (value: boolean) => void;
  resetLabel: string;
}) {
  const input = useRef<HTMLInputElement>(null);
  const [error, setError] = useState('');
  async function upload(file: File) {
    setBusy(true);
    setError('');
    try {
      change(await thumbnail(file));
    } catch (e) {
      setError(describe(e));
    } finally {
      setBusy(false);
    }
  }
  return (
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
          <Upload /> {value?.startsWith(PRODUCT_ICON_PREFIX) ? 'Replace image' : 'Upload image'}
        </button>
        {value !== null && (
          <button
            type="button"
            className="link"
            disabled={busy}
            onClick={() => {
              setError('');
              change(null);
            }}
          >
            <RotateCcw /> {resetLabel}
          </button>
        )}
      </div>
      <small>PNG, JPEG or WebP up to 5 MB. Only a small thumbnail is saved locally.</small>
      {error && (
        <p className="warn" role="alert">
          {error}
        </p>
      )}
    </div>
  );
}
