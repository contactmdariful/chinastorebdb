import { describe, it, expect, vi } from 'vitest';
const mocks = vi.hoisted(() => ({ invoke: vi.fn() }));
vi.mock('@/integrations/supabase/client', () => ({ supabase: { functions: { invoke: mocks.invoke } } }));
import { manualOrderTotals } from './adminShipping';
import { courierPhone, courierCacheState, refreshAdminCourier } from './adminCourier';
import { productsForOrder, recoveryProducts } from './adminOrderProducts';
const free = { product: { id: 'free', price: 100, free_shipping: true }, quantity: 1 };
const regular = { product: { id: 'regular', price: 200, free_shipping: false }, quantity: 1 };
const rates = { inside_dhaka: 60, outside_dhaka: 120 };
describe('verified manual shipping policy', () => {
  it('single free product has zero shipping and total 100', () => expect(manualOrderTotals([free], 'outside_dhaka', rates, 0)).toMatchObject({ shippingCost: 0, total: 100 }));
  it('regular product charges configured delivery', () => expect(manualOrderTotals([regular], 'outside_dhaka', rates, 0)).toMatchObject({ shippingCost: 120, total: 320 }));
  it('mixed cart is not free', () => expect(manualOrderTotals([free, regular], 'outside_dhaka', rates, 0)).toMatchObject({ shippingCost: 120, total: 420 }));
  it('a pack with its own price is charged that price', () => expect(manualOrderTotals([{ ...regular, variant: { price: 90 }, quantity: 2 }], 'outside_dhaka', rates, 0)).toMatchObject({ subtotal: 180, total: 300 }));
  it('quantity changes subtotal but not free eligibility', () => expect(manualOrderTotals([{ ...free, quantity: 3 }], 'outside_dhaka', rates, 0)).toMatchObject({ shippingCost: 0, total: 300 }));
  it('zone change recalculates regular shipping', () => expect(manualOrderTotals([regular], 'inside_dhaka', rates, 0)).toMatchObject({ shippingCost: 60, total: 260 }));
  it('discount is independent of free shipping', () => expect(manualOrderTotals([free], 'outside_dhaka', rates, 25)).toMatchObject({ shippingCost: 0, validDiscount: 25, total: 75 }));
  it('discount is independent of regular shipping', () => expect(manualOrderTotals([regular], 'outside_dhaka', rates, 25)).toMatchObject({ shippingCost: 120, validDiscount: 25, total: 295 }));
  it('removing free product restores mixed policy and keeps discount', () => expect(manualOrderTotals([regular], 'outside_dhaka', rates, 25).total).toBe(295));
  it('configured zero rate is not replaced by a fallback', () => expect(manualOrderTotals([regular], 'inside_dhaka', { inside_dhaka: 0 }, 0).shippingCost).toBe(0));
});
describe('order snapshots', () => {
  it('recovers variants and quantities only from this draft', () => expect(recoveryProducts(JSON.stringify({ cart_data: [{ productId: 'a', productName: 'Saved name', size: 'L', color: 'Blue', quantity: 2 }] }))[0]).toMatchObject({ product_id: 'a', product_name: 'Saved name', size: 'L', color: 'Blue', quantity: 2 }));
  it('preserves deleted product snapshot and never joins another order', () => {
    const snapshot = { id: 'line', product_id: null, product_name: 'Deleted product', size: 'L', color: null, quantity: 3, image_url: null };
    const map = new Map([['order-a', [snapshot]]]);
    expect(productsForOrder({ id: 'order-a', status: 'pending' }, map)[0]).toEqual(snapshot);
    expect(productsForOrder({ id: 'order-b', status: 'pending' }, map)).toEqual([]);
  });
  it('malformed draft is empty, not invented data', () => expect(recoveryProducts('bad json')).toEqual([]));
});
describe('courier cache and duplicate checks', () => {
  it('normalizes equivalent customer numbers to one key', () => expect(courierPhone('+880 1712345678')).toBe(courierPhone('01712345678')));
  it('missing cache is unavailable, not a risk-derived rating', () => expect(courierCacheState()).toBe('unavailable'));
  it('unknown expiry is stale', () => expect(courierCacheState({ expires_at: null } as never)).toBe('stale'));
  it('expiry controls stale state', () => expect(courierCacheState({ expires_at: '2026-01-01T00:00:00Z' } as never, Date.parse('2026-11-21'))).toBe('stale'));
  it('concurrent same-phone manual checks share one provider request', async () => {
    mocks.invoke.mockResolvedValueOnce({ data: { success: true }, error: null });
    await Promise.all([refreshAdminCourier('01712345678','staff'), refreshAdminCourier('8801712345678','staff')]);
    expect(mocks.invoke).toHaveBeenCalledTimes(1);
  });
});describe('cancelled incomplete checkout', () => {
  const notes = JSON.stringify({ source: 'abandoned_checkout', cart_data: [{ productId: 'a', productName: 'Rack', quantity: 1 }] });
  it('still shows the saved cart after it is cancelled', () => expect(productsForOrder({ id: 'x', status: 'cancelled', notes }, new Map())[0]).toMatchObject({ product_name: 'Rack' }));
  it('a normal order with a plain note shows no invented products', () => expect(productsForOrder({ id: 'x', status: 'cancelled', notes: 'call before 5pm' }, new Map())).toEqual([]));
});
