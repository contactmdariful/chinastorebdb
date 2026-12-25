import { describe, expect, it } from 'vitest';
import { matchesProductView, productStock, sortProducts, type ProductRow } from './productList';
import { toCsv } from './csv';
import { pageRows } from '@/components/admin/list/Paginator';

const p = (o: Partial<ProductRow>): ProductRow => ({ id: 'x', name_en: 'X', price: 100, is_active: true, is_featured: false, created_at: '2026-01-01', variants: [], category_ids: [], ...o });

describe('admin product list', () => {
  it('views by status, featured and stock', () => {
    const out = p({ variants: [{ stock: 0 }] }), low = p({ variants: [{ stock: 2 }, { stock: 1 }] }), ok = p({ variants: [{ stock: 40 }], is_featured: true, is_active: false });
    expect(productStock(low)).toBe(3);
    expect([out, low, ok].filter((r) => matchesProductView(r, 'out'))).toEqual([out]);
    expect([out, low, ok].filter((r) => matchesProductView(r, 'low'))).toEqual([low]);
    expect([out, low, ok].filter((r) => matchesProductView(r, 'featured'))).toEqual([ok]);
    expect([out, low, ok].filter((r) => matchesProductView(r, 'inactive'))).toEqual([ok]);
    expect([out, low, ok].filter((r) => matchesProductView(r, 'all'))).toHaveLength(3);
  });
  it('sorts', () => {
    const a = p({ id: 'a', price: 300, created_at: '2026-01-02', variants: [{ stock: 9 }] }), b = p({ id: 'b', price: 100, created_at: '2026-01-03', variants: [{ stock: 1 }] });
    expect(sortProducts([a, b], 'newest').map((r) => r.id)).toEqual(['b', 'a']);
    expect(sortProducts([a, b], 'price_desc').map((r) => r.id)).toEqual(['a', 'b']);
    expect(sortProducts([a, b], 'stock_asc').map((r) => r.id)).toEqual(['b', 'a']);
  });
  it('pages, never past the end', () => {
    const rows = Array.from({ length: 30 }, (_, i) => i);
    expect(pageRows(rows, 2, 25)).toEqual({ rows: [25, 26, 27, 28, 29], page: 2 });
    expect(pageRows(rows, 9, 25).page).toBe(2);
  });
  it('CSV keeps commas, quotes and Bangla, and never starts a formula', () => {
    expect(toCsv([{ Name: 'শু র‍্যাক, বড়', Note: 'say "hi"', F: '=1+1' }])).toBe('Name,Note,F\r\n"শু র‍্যাক, বড়","say ""hi""",\'=1+1');
  });
});
