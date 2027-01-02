import { useState } from 'react';
import {
  Milk,
  Egg,
  Carrot,
  Apple,
  Wheat,
  CookingPot,
  CupSoda,
  Popcorn,
  CakeSlice,
  Dumbbell,
  Soup,
  Croissant,
  House,
  Bath,
  PencilLine,
  Plug,
  HeartPulse,
  Shapes,
  Tags,
  type LucideIcon,
} from 'lucide-react';
import { categorySchema, PRODUCT_ICON_PREFIX, type Category } from '@trackmyexpense/shared';
import { client, useData, useSpace, refresh, request, title } from '@/lib/api';
import { ConfirmationDialog, FilterDropdown } from '@/components/common';
import { IconUpload } from '@/components/iconUpload';

const icons: Record<string, LucideIcon> = {
  milk: Milk,
  egg: Egg,
  carrot: Carrot,
  apple: Apple,
  wheat: Wheat,
  'cooking-pot': CookingPot,
  'cup-soda': CupSoda,
  popcorn: Popcorn,
  'cake-slice': CakeSlice,
  dumbbell: Dumbbell,
  soup: Soup,
  croissant: Croissant,
  house: House,
  bath: Bath,
  pencil: PencilLine,
  plug: Plug,
  'heart-pulse': HeartPulse,
  shapes: Shapes,
};
const imagePath = (id: string) => 'categories/' + encodeURIComponent(id) + '/icon';

function useCategoryImage(category?: Category) {
  const { data } = useData<{ icon: string | null }>(
    imagePath(category?.id ?? ''),
    {},
    !!category?.hasImage,
  );
  return category?.hasImage ? (data?.icon ?? null) : null;
}

function CategoryBadge({
  icon,
  colour,
  image,
}: Pick<Category, 'icon' | 'colour'> & { image: string | null }) {
  const Icon = icons[icon] ?? Tags;
  return (
    <span aria-hidden className="catIcon" style={{ color: colour, background: colour + '19' }}>
      {image?.startsWith(PRODUCT_ICON_PREFIX) ? <img src={image} alt="" /> : <Icon />}
    </span>
  );
}

export function CategoryIcon({ category }: { category?: Category }) {
  const image = useCategoryImage(category);
  return (
    <CategoryBadge
      icon={category?.icon ?? ''}
      colour={category?.colour ?? '#778399'}
      image={image}
    />
  );
}

export function CategoryEditor({
  cat,
  close,
  onSaved,
}: {
  cat?: Category;
  close: () => void;
  onSaved: (categoryId: string) => void;
}) {
  const { categories } = useSpace();
  const savedImage = useCategoryImage(cat);
  const [image, setImage] = useState<string | null>();
  const [uploading, setUploading] = useState(false);
  const preview = image === undefined ? savedImage : image;
  const [name, rename] = useState(cat?.displayName ?? ''),
    [colour, paint] = useState(cat?.colour ?? '#7133f6'),
    [icon, select] = useState(cat?.icon ?? 'shapes');
  const [mode, action] = useState('edit'),
    [target, choose] = useState('');
  const heading =
    mode === 'edit' ? (cat ? 'Edit category' : 'Create category') : title(mode) + ' category';
  return (
    <ConfirmationDialog
      heading={heading}
      close={close}
      disabled={uploading}
      action={mode === 'edit' ? 'Save category' : heading}
      submit={async () => {
        const path = cat ? 'categories/' + cat.id : 'categories';
        let selected = target;
        if (mode === 'edit') {
          const displayName = categorySchema.shape.displayName.safeParse(name);
          if (!displayName.success)
            throw new Error(
              "Use a name up to 48 characters with letters, spaces or & ' . ( ) / -.",
            );
          const result = await request<Category>(
            path,
            { displayName: displayName.data, colour, icon, image },
            cat ? 'PATCH' : 'POST',
          );
          selected = result.id;
          if (image !== undefined) client.setQueryData([imagePath(selected), {}], { icon: image });
        } else {
          await request(path + '/' + mode, mode === 'merge' ? { target } : {});
        }
        await refresh();
        onSaved(selected);
      }}
    >
      {mode === 'edit' ? (
        <>
          <label>
            Category name
            <input required value={name} maxLength={48} onChange={(e) => rename(e.target.value)} />
          </label>
          <div className="flexrow iconPreview">
            <CategoryBadge icon={icon} colour={colour} image={preview} />
            <div>
              <h3>{name.trim() || 'Category icon'}</h3>
              <small>{preview ? 'Custom image' : 'Built-in icon'}</small>
            </div>
          </div>
          <IconUpload
            value={preview}
            change={setImage}
            busy={uploading}
            setBusy={setUploading}
            resetLabel="Use built-in icon"
          />
          <div className="pair">
            {!preview && (
              <label>
                Icon
                <FilterDropdown
                  label="Icon"
                  value={icon}
                  options={Object.keys(icons)}
                  change={select}
                />
              </label>
            )}
            <label>
              Colour
              <input type="color" value={colour} onChange={(e) => paint(e.target.value)} />
            </label>
          </div>
          {cat && (
            <div className="between">
              <button
                type="button"
                className="link"
                disabled={uploading}
                onClick={() => action('merge')}
              >
                Merge into another category
              </button>
              <button
                type="button"
                className="link"
                disabled={uploading}
                onClick={() => action('archive')}
              >
                Archive unused category
              </button>
            </div>
          )}
        </>
      ) : mode === 'merge' ? (
        <>
          <p>
            Move all current products in {cat?.displayName} to the chosen category as manual
            assignments. This archives the source and preserves its history. This cannot be undone
            from this screen.
          </p>
          <FilterDropdown
            value={target}
            label="Merge into"
            options={[
              ['', 'Select destination'],
              ...categories
                .filter((c) => c.active && c.id !== cat?.id)
                .map((c) => [c.id, c.displayName] as const),
            ]}
            change={choose}
          />
        </>
      ) : (
        <p>Archive {cat?.displayName}? Categories with linked history are protected.</p>
      )}
    </ConfirmationDialog>
  );
}
