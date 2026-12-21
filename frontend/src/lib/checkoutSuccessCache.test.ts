import { afterEach, describe, expect, it, vi } from 'vitest';
import { cacheCheckoutSuccess, readCheckoutSuccess } from './checkoutSuccessCache';

const summary = { orderNumber: '123', total: 3499, items: [{ productName: 'Rack', quantity: 1, price: 2999 }] };

describe('optional checkout success cache', () => {
  afterEach(() => { vi.restoreAllMocks(); sessionStorage.clear(); });
  it('does not fail an already saved order when storage writes are blocked', () => {
    vi.spyOn(Storage.prototype, 'setItem').mockImplementation(() => { throw new Error('QuotaExceededError'); });
    expect(() => cacheCheckoutSuccess('123', summary)).not.toThrow();
  });
  it('falls back when storage reads are blocked', () => {
    vi.spyOn(Storage.prototype, 'getItem').mockImplementation(() => { throw new Error('SecurityError'); });
    expect(readCheckoutSuccess('123')).toBeNull();
  });
  it('keeps only the order number, total and products, never customer details', () => {
    cacheCheckoutSuccess('123', { ...summary, customerName: 'Rahim', customerPhone: '01712345678', customerAddress: 'Mirpur' } as never);
    const raw = sessionStorage.getItem('order_success_123') || '';
    expect(raw).not.toMatch(/Rahim|01712345678|Mirpur|customer/);
    expect(readCheckoutSuccess('123')).toEqual(summary);
    expect(readCheckoutSuccess('123')).toBeNull();
  });
});
