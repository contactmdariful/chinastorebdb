import { describe, expect, it } from 'vitest';
import { joinedWithin, matchesCustomerView, sortCustomers, statsFor, type CustomerRow } from './customerList';

const c = (o: Partial<CustomerRow>): CustomerRow => ({ id: 'x', name: 'X', phone: '01700000000', risk_score: 0, is_blocked: false, created_at: '2026-12-01 10:00:00', ...o });
const stats = { '1711111111': { orders: 3, delivered: 2, failed: 1, spent: 3000, last_order_at: '2026-12-20' }, '1722222222': { orders: 1, delivered: 0, failed: 1, spent: 0, last_order_at: '2026-12-10' } };

describe('admin customer list', () => {
  it('reads real counts by phone in either format', () => {
    expect(statsFor(c({ phone: '8801711111111' }), stats).orders).toBe(3);
    expect(statsFor(c({ phone: '01799999999' }), stats).orders).toBe(0);
  });
  it('views', () => {
    const a = c({ phone: '01711111111' }), b = c({ phone: '01722222222', risk_score: 80 }), blocked = c({ is_blocked: true });
    const v = (view: string) => [a, b, blocked].filter((x) => matchesCustomerView(x, statsFor(x, stats), view));
    expect(v('returning')).toEqual([a]);
    expect(v('new')).toEqual([b, blocked]);
    expect(v('risky')).toEqual([b]);
    expect(v('blocked')).toEqual([blocked]);
  });
  it('sorts by orders and money spent; joined within days', () => {
    const a = c({ id: 'a', phone: '01711111111' }), b = c({ id: 'b', phone: '01722222222' });
    expect(sortCustomers([b, a], 'orders', stats).map((x) => x.id)).toEqual(['a', 'b']);
    expect(sortCustomers([b, a], 'spent', stats).map((x) => x.id)).toEqual(['a', 'b']);
    expect(joinedWithin(c({ created_at: '2026-12-20 10:00:00' }), '7', Date.parse('2026-12-25T10:00:00Z'))).toBe(true);
    expect(joinedWithin(c({ created_at: '2026-11-01 10:00:00' }), '7', Date.parse('2026-12-25T10:00:00Z'))).toBe(false);
  });
});
