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
import { categorySchema, type Category } from '@trackmyexpense/shared';
import { useSpace, refresh, request, title } from '@/lib/api';
import { ConfirmationDialog, FilterDropdown } from '@/components/common';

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
export function CategoryIcon({ category }: { category?: Category }) {
  const Icon = icons[category?.icon ?? ''] ?? Tags,
    colour = category?.colour ?? '#778399';
  return (
    <span className="catIcon" style={{ color: colour, background: colour + '19' }}>
      <Icon />
    </span>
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
            { displayName: displayName.data, colour, icon },
            cat ? 'PATCH' : 'POST',
          );
          selected = result.id;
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
          <div className="pair">
            <label>
              Icon
              <FilterDropdown
                label="Icon"
                value={icon}
                options={Object.keys(icons)}
                change={select}
              />
            </label>
            <label>
              Colour
              <input type="color" value={colour} onChange={(e) => paint(e.target.value)} />
            </label>
          </div>
          {cat && (
            <div className="between">
              <button type="button" className="link" onClick={() => action('merge')}>
                Merge into another category
              </button>
              <button type="button" className="link" onClick={() => action('archive')}>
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
