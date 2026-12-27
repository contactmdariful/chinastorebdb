/**
 * Size / pack / colour choices of one product, in one place for the product page, the quick-add dialog and the
 * order forms. Mirrors the server rule (backend/app/Support/Orders/VariantPricing.php): a variant fits a pick when
 * it has that colour (or none) and that size (or none); an exact colour, then an exact size, wins.
 */
export interface OptionVariant {
  id?: string;
  stock: number;
  price?: number | null;
  compare_price?: number | null;
  weight_g?: number | null;
  size?: { name: string; sort_order?: number } | null;
  color?: { name: string } | null;
}

const same = (a: string, b: string) => a.trim().toLowerCase() === b.trim().toLowerCase();

/** "Default" is the placeholder older carts and the quick-add dialog send when no size was picked. */
export const isNoSize = (size?: string | null) => !size || same(size, 'default');

export function pickVariant<T extends OptionVariant>(variants: T[], size: string | null | undefined, color: string | null | undefined): T | null {
  let best: T | null = null;
  let bestScore = -1;
  for (const v of variants) {
    let score = 0;
    if (color) {
      if (v.color && !same(v.color.name, color)) continue;
      if (v.color) score += 2;
    } else if (!v.color) score += 1;
    if (!isNoSize(size)) {
      if (v.size && !same(v.size.name, size as string)) continue;
      if (v.size) score += 2;
    } else if (!v.size) score += 1;
    if (score > bestScore) {
      best = v;
      bestScore = score;
    }
  }
  return best;
}

export interface SizeOption { name: string; sortOrder: number; stock: number; price: number | null }

/** Sizes/packs on offer (with the picked colour, when there is one): stock added up, the cheapest own price. */
export function sizeOptions(variants: OptionVariant[], color?: string | null): SizeOption[] {
  const map = new Map<string, SizeOption>();
  for (const v of variants) {
    if (!v.size) continue;
    if (color && v.color && !same(v.color.name, color)) continue;
    const cur = map.get(v.size.name) ?? { name: v.size.name, sortOrder: v.size.sort_order ?? 0, stock: 0, price: null };
    cur.stock += Math.max(0, v.stock);
    if (v.price != null && v.price > 0 && (cur.price == null || v.price < cur.price)) cur.price = v.price;
    map.set(v.size.name, cur);
  }
  return [...map.values()].sort((a, b) => a.sortOrder - b.sortOrder || a.name.localeCompare(b.name));
}

/** A variant's own price when it has one, else the product's. */
export const variantPrice = (base: number, v?: OptionVariant | null) => (v && v.price != null && v.price > 0 ? v.price : base);

export const variantComparePrice = (baseCompare: number | null | undefined, v?: OptionVariant | null) =>
  v && v.price != null && v.price > 0 ? (v.compare_price != null && v.compare_price > v.price ? v.compare_price : null) : baseCompare ?? null;

/** True when any variant carries its own price (the product page then shows "from ৳X" until a pick is made). */
export const hasOwnPrices = (variants: OptionVariant[]) => variants.some((v) => v.price != null && v.price > 0);

/** Lowest price a customer can pay for the product (own variant prices count). */
export function fromPrice(base: number, variants: OptionVariant[]): number {
  const prices = variants.filter((v) => v.stock > 0).map((v) => variantPrice(base, v));
  return prices.length ? Math.min(...prices) : base;
}

/** Weight text for packs, e.g. 1000 → "1 kg", 250 → "250 g". */
export const formatWeight = (g?: number | null) => (g == null || g <= 0 ? '' : g >= 1000 && g % 1000 === 0 ? `${g / 1000} kg` : g >= 1000 ? `${(g / 1000).toFixed(2).replace(/0+$/, '').replace(/\.$/, '')} kg` : `${g} g`);
