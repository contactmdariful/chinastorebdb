import { beforeEach, describe, expect, it, vi } from 'vitest';
import { QueryClient } from '@tanstack/react-query';
import type { Category } from '@/types/database';

const { from, read, response } = vi.hoisted(() => {
  const response = { data: [] as unknown[], error: null as Error | null };
  const read = vi.fn(async () => response);
  const query = { select: vi.fn(() => query), eq: vi.fn(() => query), order: read };
  return { from: vi.fn(() => query), read, response };
});
vi.mock('@/integrations/supabase/client', () => ({ supabase: { from } }));
import { readActiveCategories, categoryTree, groupCategories } from './categoryRead';

const rows = [
  { id: 'home', type: 'product_type', parent_id: null, slug: 'home', image_url: 'home.jpg', sort_order: 0 },
  { id: 'rack', type: 'product_type', parent_id: 'home', slug: 'rack', image_url: 'rack.jpg', sort_order: 1 },
  { id: 'summer', type: 'season', parent_id: null, slug: 'summer', sort_order: 2 },
] as Category[];

describe('public category request sharing', () => {
  beforeEach(() => { vi.clearAllMocks(); response.data = rows; response.error = null; });

  it('feeds tree and grouped consumers with one request and identical rows', async () => {
    const client = new QueryClient();
    const [tree, grouped] = await Promise.all([
      client.fetchQuery({ queryKey: ['category-tree'], queryFn: async () => categoryTree(await readActiveCategories()) }),
      client.fetchQuery({ queryKey: ['categories-grouped'], queryFn: async () => groupCategories(await readActiveCategories()) }),
    ]);
    expect(from).toHaveBeenCalledTimes(1);
    expect(tree[0].children).toEqual([rows[1]]);
    expect(tree[0].image_url).toBe('home.jpg');
    expect(grouped.product_type).toEqual(rows.slice(0, 2));
    expect(grouped.season).toEqual([rows[2]]);
    client.clear();
  });

  it('does not cache settled reads, so changed categories refresh', async () => {
    await readActiveCategories();
    response.data = [rows[2]];
    expect(await readActiveCategories()).toEqual([rows[2]]);
    expect(from).toHaveBeenCalledTimes(2);
  });

  it('releases a failed request so the next attempt can recover', async () => {
    response.error = new Error('temporarily unavailable');
    await expect(readActiveCategories()).rejects.toThrow('temporarily unavailable');
    response.error = null;
    expect(await readActiveCategories()).toEqual(rows);
    expect(read).toHaveBeenCalledTimes(2);
  });
});