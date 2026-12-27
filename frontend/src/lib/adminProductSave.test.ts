import { describe, expect, it, vi } from 'vitest';
import { variantChanges, saveProductRelations } from './adminProductSave';
import type { ProductVariant } from '@/types/database';
import { supabase } from '@/integrations/supabase/client';

vi.mock('@/integrations/supabase/client', () => ({ supabase: { from: vi.fn() } }));

const old: ProductVariant = { id: 'existing', product_id: 'product', size_id: null, color_id: null, stock: 10, image_url: null, sku_suffix: 'sku', created_at: '' };
describe('product inventory updates', () => {
  it('does not rewrite unchanged inventory or delete its identity', () => {
    expect(variantChanges([old], [{ size_id: null, color_id: null, stock: 10 }])).toEqual({ removed: [], inserted: [], updated: [] });
  });
  it('updates stock on the existing row rather than recreating it', () => {
    expect(variantChanges([old], [{ size_id: null, color_id: null, stock: 7 }]).updated).toEqual([{ id: 'existing', patch: { stock: 7 } }]);
  });
  it('changing an image does not overwrite stock', () => {
    expect(variantChanges([old], [{ size_id: null, color_id: null, stock: 10, image_url: 'new' }]).updated).toEqual([{ id: 'existing', patch: { image_url: 'new' } }]);
  });
  it('a pack price or weight change patches only those columns', () => {
    const pack: ProductVariant = { ...old, price: 480, compare_price: null, weight_g: 500 };
    expect(variantChanges([pack], [{ size_id: null, color_id: null, stock: 10, price: 450, compare_price: 520, weight_g: 500 }]).updated)
      .toEqual([{ id: 'existing', patch: { price: 450, compare_price: 520 } }]);
    expect(variantChanges([pack], [{ size_id: null, color_id: null, stock: 10, price: 480, compare_price: null, weight_g: 500 }]).updated).toEqual([]);
  });
  it('clearing a pack price goes back to the product price (null)', () => {
    const pack: ProductVariant = { ...old, price: 480 };
    expect(variantChanges([pack], [{ size_id: null, color_id: null, stock: 10, price: null }]).updated).toEqual([{ id: 'existing', patch: { price: null } }]);
  });
  it('retains a zero-stock option', () => {
    expect(variantChanges([], [{ size_id: null, color_id: null, stock: 0 }]).inserted).toHaveLength(1);
  });
  it('unchanged empty relations send no database requests', async () => {
    vi.mocked(supabase.from).mockClear();
    await saveProductRelations('product', null, { variants: [], images: [], categories: [], specs: [] });
    expect(supabase.from).not.toHaveBeenCalled();
  });
  it('a failed relation write cannot report successful save', async () => {
    vi.mocked(supabase.from).mockReturnValue({ insert: async () => ({ error: { message: 'Write denied' } }) } as unknown as ReturnType<typeof supabase.from>);
    await expect(saveProductRelations('product', null, { variants: [], images: [], categories: ['category'], specs: [] })).rejects.toThrow('Write denied');
  });
});