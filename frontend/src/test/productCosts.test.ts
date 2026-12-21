import { readFileSync } from 'node:fs';
import { execSync } from 'node:child_process';
import { describe, expect, it, vi } from 'vitest';

const rpc = vi.fn();
vi.mock('@/integrations/supabase/client', () => ({ supabase: { rpc: (...a: unknown[]) => rpc(...a) } }));
import { fetchProductCosts, withProductCosts } from '@/lib/productCosts';

describe('staff-only product cost', () => {
  it('merges costs from staff_product_costs by product id', async () => {
    rpc.mockResolvedValueOnce({ data: [{ product_id: 'a', cost_price: '120.50' }, { product_id: 'b', cost_price: null }], error: null });
    const rows = await withProductCosts([{ id: 'a', name: 'A' }, { id: 'b', name: 'B' }, { id: 'c', name: 'C' }]);
    expect(rpc).toHaveBeenCalledWith('staff_product_costs', { _product_ids: ['a', 'b', 'c'] });
    expect(rows.map(r => r.cost_price)).toEqual([120.5, null, null]);
  });
  it('makes no request for an empty list and surfaces errors', async () => {
    rpc.mockClear();
    expect((await fetchProductCosts([])).size).toBe(0);
    expect(rpc).not.toHaveBeenCalled();
    rpc.mockResolvedValueOnce({ data: null, error: new Error('not authorized') });
    await expect(fetchProductCosts(['a'])).rejects.toThrow('not authorized');
  });
  it('no app code reads products.cost_price or products * directly', () => {
    const hits = execSync(`grep -rln "from('products')" src --include=*.ts --include=*.tsx || true`, { encoding: 'utf8' }).split('\n').filter(f => f && !f.includes('/test/'));
    for (const file of hits) {
      const src = readFileSync(file, 'utf8');
      for (const m of src.matchAll(/from\('products'\)\s*\.select\(\s*([`'"])([\s\S]*?)\1/g)) {
        const top = m[2].replace(/\([^()]*(\([^()]*\))*[^()]*\)/g, '');
        expect(top, `${file}: products select must not include cost_price`).not.toMatch(/\bcost_price\b/);
        expect(top.trim().startsWith('*'), `${file}: products select must list columns`).toBe(false);
      }
    }
  });
});
