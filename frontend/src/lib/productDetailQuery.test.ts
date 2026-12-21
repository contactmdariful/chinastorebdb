import { QueryClient } from '@tanstack/react-query';
import { describe, expect, it, vi } from 'vitest';
const mock = vi.hoisted(() => {
  const sample = { id: 'p', price: 1200, free_shipping: true, product_images: [{ image_url: 'one' }, { image_url: 'two' }], product_variants: [{ id: 'v', stock: 3 }], product_categories: [{ categories: { id: 'cat' } }], product_specifications: [{ spec_key: 'Material', spec_value: 'Steel' }] };
  const query: Record<string, any> = {};
  for (const key of ['select', 'eq']) query[key] = vi.fn(() => query);
  query.maybeSingle = vi.fn(async () => ({ data: sample, error: null }));
  return { query, from: vi.fn(() => query) };
});
vi.mock('@/integrations/supabase/client', () => ({ supabase: { from: mock.from } }));
import { productDetailQuery, PRODUCT_DETAIL_STALE_MS } from './productDetailQuery';

describe('revision-aware public detail cache', () => {
  it('mount after prefetch reuses one read for ten minutes without losing gallery, inventory or specifications', async () => {
    mock.from.mockClear();
    const client = new QueryClient();
    expect(PRODUCT_DETAIL_STALE_MS).toBe(600_000);
    await client.prefetchQuery(productDetailQuery('rack'));
    const product = await client.fetchQuery(productDetailQuery('rack'));
    expect(mock.from).toHaveBeenCalledTimes(1);
    expect(product?.images).toHaveLength(2);
    expect(product?.variants?.[0].stock).toBe(3);
    expect(product?.specifications?.[0].spec_value).toBe('Steel');
    expect(product?.price).toBe(1200);
    expect(product?.free_shipping).toBe(true);
    await client.invalidateQueries({ queryKey: ['product', 'rack'] });
    await client.fetchQuery(productDetailQuery('rack'));
    expect(mock.from).toHaveBeenCalledTimes(2);
    expect(client.getQueryData(['product', 'other'])).toBeUndefined();
    client.clear();
  });
});