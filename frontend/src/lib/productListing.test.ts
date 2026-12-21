import { describe, it, expect, vi } from 'vitest';

const { query, sample } = vi.hoisted(() => {
  const sample = {
    id: 'p1', price: 2999, free_shipping: true,
    product_images: [{ image_url: 'first-image' }],
    product_variants: [{ id: 'red', stock: 5 }, { id: 'blue', stock: 7 }],
    product_categories: [{ categories: { slug: 'living-room' } }],
  };
  const query: Record<string, any> = {};
  for (const name of ['select', 'eq', 'order', 'limit', 'in', 'gte', 'lte', 'ilike', 'range', 'abortSignal']) query[name] = vi.fn(() => query);
  query.then = (resolve: (value: unknown) => unknown) => Promise.resolve({ data: [sample], count: 33, error: null }).then(resolve);
  return { query, sample };
});
vi.mock('@/integrations/supabase/client', () => ({ supabase: { from: vi.fn(() => query) } }));
import { fetchProductListing, fetchProductPage } from './productListing';

describe('storefront listing', () => {
  it('bounds each page to 16 products with deterministic tie-breaking', async () => {
    const page = await fetchProductPage({}, 1);
    expect(query.range).toHaveBeenCalledWith(16, 31);
    expect(query.order).toHaveBeenCalledWith('id', { ascending: true });
    expect(page.total).toBe(33);
    expect(page.products[0].variants).toEqual(sample.product_variants);
  });
  it('filters category parents on the server while retaining all cart categories', async () => {
    const page = await fetchProductPage({ categoryGroups: [['home', 'living-room'], ['accessories']] }, 0);
    expect(query.select).toHaveBeenCalledWith(expect.stringContaining('filter0:product_categories!inner(categories!inner(slug))'), { count: 'exact' });
    expect(query.in).toHaveBeenCalledWith('filter0.categories.slug', ['home', 'living-room']);
    expect(query.in).toHaveBeenCalledWith('filter1.categories.slug', ['accessories']);
    expect(page.products[0].categories[0].slug).toBe('living-room');
  });
  it('applies brand, price, literal search and sort before the page range', async () => {
    const signal = new AbortController().signal;
    await fetchProductPage({ brandSlug: 'acme', brandIds: ['b1'], priceRange: [100, 500], search: '20%_off', sort: 'price_low' }, 0, signal);
    expect(query.eq).toHaveBeenCalledWith('brandFilter.slug', 'acme');
    expect(query.in).toHaveBeenCalledWith('brand_id', ['b1']);
    expect(query.gte).toHaveBeenCalledWith('price', 100);
    expect(query.lte).toHaveBeenCalledWith('price', 500);
    expect(query.ilike).toHaveBeenCalledWith('name_en', '%20\\%\\_off%');
    expect(query.order).toHaveBeenCalledWith('price', { ascending: true });
    expect(query.abortSignal).toHaveBeenCalledWith(signal);
  });
  it('only requests the first ordered image, retaining variants for checkout', async () => {
    const products = await fetchProductListing();
    expect(query.order).toHaveBeenCalledWith('sort_order', { referencedTable: 'product_images', ascending: true });
    expect(query.limit).toHaveBeenCalledWith(1, { referencedTable: 'product_images' });
    expect(products[0].variants).toEqual(sample.product_variants);
    expect(products[0].variants?.reduce((sum, v) => sum + v.stock, 0)).toBe(12);
    expect(products[0].free_shipping).toBe(true);
    expect(products[0].price).toBe(2999);
    expect(products[0].categories[0].slug).toBe('living-room');
  });
});