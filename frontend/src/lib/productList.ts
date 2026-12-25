/** The admin product list: views, stock and sorting (kept apart from the page so they can be tested). */
export interface ProductRow {
  id: string; name_en: string; price: number | string; is_active: boolean; is_featured: boolean; created_at: string;
  variants?: { stock: number | string | null }[]; category_ids: string[]; brand_id?: string | null;
}

export const LOW_STOCK = 5;

export const productStock = (p: Pick<ProductRow, 'variants'>) => (p.variants || []).reduce((n, v) => n + (Number(v.stock) || 0), 0);

export const PRODUCT_VIEWS: { value: string; label: string; tone?: 'danger' | 'warning' }[] = [
  { value: 'all', label: 'All' },
  { value: 'active', label: 'Active' },
  { value: 'inactive', label: 'Inactive' },
  { value: 'featured', label: 'Featured' },
  { value: 'out', label: 'Out of stock', tone: 'danger' },
  { value: 'low', label: 'Low stock', tone: 'warning' },
];

export function matchesProductView(p: ProductRow, view: string): boolean {
  const stock = productStock(p);
  switch (view) {
    case 'active': return p.is_active;
    case 'inactive': return !p.is_active;
    case 'featured': return p.is_featured;
    case 'out': return stock <= 0;
    case 'low': return stock > 0 && stock <= LOW_STOCK;
    default: return true;
  }
}

export function sortProducts<T extends ProductRow>(rows: T[], sort: string): T[] {
  const by: Record<string, (a: T, b: T) => number> = {
    newest: (a, b) => b.created_at.localeCompare(a.created_at),
    oldest: (a, b) => a.created_at.localeCompare(b.created_at),
    name: (a, b) => a.name_en.localeCompare(b.name_en),
    price_desc: (a, b) => Number(b.price) - Number(a.price),
    price_asc: (a, b) => Number(a.price) - Number(b.price),
    stock_asc: (a, b) => productStock(a) - productStock(b),
    stock_desc: (a, b) => productStock(b) - productStock(a),
  };
  return [...rows].sort(by[sort] ?? by.newest);
}
