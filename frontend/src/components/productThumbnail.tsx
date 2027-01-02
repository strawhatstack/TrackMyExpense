import { PRODUCT_ICON_PREFIX, type ProductIconSetting } from '@trackmyexpense/shared';
import { useData, useSpace } from '@/lib/api';

// Check product types before flavours or broad categories. A brand name alone
// (for example, one containing "health") does not identify a product.
const pictures: [RegExp, string][] = [
  [/\b(?:ice[ -]?cream|kulfi)\b/i, '🍦'],
  [/\b(?:yogh?urt|curd|dahi)\b/i, '🥣'],
  [/\b(?:cheese|paneer)\b/i, '🧀'],
  [/\b(?:pav|pao|buns?|bread|loaf|bakery|toast|rusk)\b/i, '🍞'],
  [/\bcroissants?\b/i, '🥐'],
  [/\b(?:chips|crisps|puffs?|popcorn|makhana|namkeen)\b/i, '🍿'],
  [/\b(?:biscuits?|cookies?|crackers?)\b/i, '🍪'],
  [/\b(?:noodles?|ramen|maggi)\b/i, '🍜'],
  [/\bcoconuts?\b/i, '🥥'],
  [/\b(?:cola|coke|soda|fizz|soft drinks?|energy drinks?)\b/i, '🥤'],
  [/\b(?:juice|smoothie|beverages?|drinks?)\b/i, '🧃'],
  [/\bwater\b/i, '💧'],
  [/\b(?:coffee|tea|chai)\b/i, '☕'],
  [/\b(?:milk|dairy|lassi|buttermilk)\b/i, '🥛'],
  [/\b(?:butter|ghee)\b/i, '🧈'],
  [/\beggs?\b/i, '🥚'],
  [/\b(?:oranges?|mandarins?|kinnow|santra)\b/i, '🍊'],
  [/\b(?:lemons?|limes?)\b/i, '🍋'],
  [/\bbananas?\b/i, '🍌'],
  [/\bgrapes?\b/i, '🍇'],
  [/\b(?:apples?|fruits?)\b/i, '🍎'],
  [/\bmango(?:es|s)?\b/i, '🥭'],
  [/\bavocados?\b/i, '🥑'],
  [/\b(?:capsicum|bell peppers?)\b/i, '🫑'],
  [/\btomato(?:es)?\b/i, '🍅'],
  [/\bpotato(?:es)?\b/i, '🥔'],
  [/\bonions?\b/i, '🧅'],
  [/\b(?:vegetables?|carrots?)\b/i, '🥕'],
  [/\b(?:rice|staples?)\b/i, '🍚'],
  [/\b(?:chocolate|sweets?)\b/i, '🍫'],
  [/\bsnacks?\b/i, '🍿'],
  [/\b(?:cooking|oil)\b/i, '🫕'],
  [/\b(?:nuts|peanuts?|almonds?|protein)\b/i, '🥜'],
  [/\b(?:soap|shampoo|personal care)\b/i, '🧼'],
  [/\b(?:household|cleaner|detergent)\b/i, '🧹'],
  [/\bstationery\b/i, '✏️'],
  [/\b(?:electronics|charger|cable)\b/i, '🔌'],
  [/\b(?:medicines?|capsules?|pharmacy)\b/i, '💊'],
];

export const productIconPath = (id: string) => 'products/' + encodeURIComponent(id) + '/icon';

function CustomThumbnail({ name, productId }: { name: string; productId: string }) {
  const { data } = useData<ProductIconSetting>(productIconPath(productId));
  return <IconPreview name={name} icon={data?.icon} />;
}

type IconProps = { name: string; productId: string; fallbackProductId?: string };

export function ProductThumbnail(props: IconProps) {
  const { preferences } = useSpace();
  return preferences.thumbnails ? <SavedIcon {...props} /> : null;
}

export function SavedIcon({ name, productId, fallbackProductId }: IconProps) {
  const { productIconIds } = useSpace();
  // A single-product family can still show its member's icon until it has its own.
  const id = [productId, fallbackProductId].find((key) => key && productIconIds.includes(key));
  return id ? <CustomThumbnail name={name} productId={id} /> : <IconPreview name={name} />;
}

export function IconPreview({ name, icon }: { name: string; icon?: string | null }) {
  // Descriptions after a vertical bar often include unrelated marketing words.
  const label = name.split('|', 1)[0]!.trim();
  const picture = icon ?? pictures.find(([pattern]) => pattern.test(label))?.[1];
  return (
    <span aria-hidden className="thumb">
      {picture?.startsWith(PRODUCT_ICON_PREFIX) ? (
        <img alt="" src={picture} />
      ) : (
        (picture ?? (
          <span className="thumbInitial">
            {label.match(/[\p{L}\p{N}]/u)?.[0].toUpperCase() ?? '·'}
          </span>
        ))
      )}
    </span>
  );
}
