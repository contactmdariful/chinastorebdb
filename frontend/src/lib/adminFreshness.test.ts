import { describe, expect, it } from 'vitest';
import { isBackendWrite } from './adminFreshness';

describe('isBackendWrite', () => {
  it('treats table writes, uploads and changing RPCs as writes', () => {
    expect(isBackendWrite('/rest/v1/products?id=eq.1', 'PATCH')).toBe(true);
    expect(isBackendWrite('https://chinastorebdb.com/rest/v1/order_items', 'POST')).toBe(true);
    expect(isBackendWrite('/storage/v1/object/products/a.webp', 'POST')).toBe(true);
    expect(isBackendWrite('/rest/v1/rpc/admin_update_order_item_price', 'POST')).toBe(true);
  });
  it('ignores reads, including read-only RPCs (no refresh loop)', () => {
    expect(isBackendWrite('/rest/v1/products?select=*', 'GET')).toBe(false);
    for (const rpc of ['admin_finance_report', 'admin_finance_series', 'admin_finance_breakdown', 'admin_finance_closings']) expect(isBackendWrite(`/rest/v1/rpc/${rpc}`, 'POST')).toBe(false);
    expect(isBackendWrite('/rest/v1/rpc/admin_finance_close', 'POST')).toBe(true);
    expect(isBackendWrite('/rest/v1/rpc/staff_product_costs', 'POST')).toBe(false);
    expect(isBackendWrite('/functions/v1/fraud-check', 'POST')).toBe(false);
    expect(isBackendWrite('/auth/v1/token?grant_type=refresh_token', 'POST')).toBe(false);
  });
});

describe('admin freshness guards', () => {
  it('storage list/sign are reads', async () => {
    const { isBackendWrite } = await import('./adminFreshness');
    expect(isBackendWrite('/storage/v1/object/list/product-images', 'POST')).toBe(false);
    expect(isBackendWrite('/storage/v1/object/sign/x/y.png', 'POST')).toBe(false);
    expect(isBackendWrite('/storage/v1/object/product-images/a.webp', 'POST')).toBe(true);
  });
  it('needs a recent click or key press', async () => {
    const { noteUserInput, recentUserInput } = await import('./adminFreshness');
    noteUserInput(1_000);
    expect(recentUserInput(10_000)).toBe(true);
    expect(recentUserInput(20_000)).toBe(false);
  });
});
