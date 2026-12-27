import { describe, expect, it } from 'vitest';
import { historyByPhone, incompletePriority, sortByPriority } from './recoveryPriority';

const NOW = Date.parse('2026-12-28T06:00:00Z');
const base = { total: 1000, customer_name: 'Rafi', customer_address: 'Dhaka', risk_score: 50, created_at: '2026-12-28T05:00:00Z' };

describe('incompletePriority', () => {
  it('puts big, complete carts of good customers on top', () => {
    const p = incompletePriority({ ...base, total: 4000, risk_score: 20 }, { delivered: 2, failed: 0 }, NOW);
    expect(p.level).toBe('high');
    expect(p.reasons).toEqual(expect.arrayContaining(['Big cart', 'Address filled', 'Good courier record', 'Bought before']));
  });
  it('pushes poor records and day-old carts down', () => {
    const p = incompletePriority({ ...base, total: 300, customer_address: '', risk_score: 90, created_at: '2026-12-26T00:00:00Z' }, { delivered: 0, failed: 3 }, NOW);
    expect(p.level).toBe('low');
    expect(p.score).toBeGreaterThanOrEqual(0);
  });
  it('stays within 0-100 and treats a missing risk score as unknown', () => {
    expect(incompletePriority({ ...base, total: 900000, risk_score: 0 }, { delivered: 5, failed: 0 }, NOW).score).toBeLessThanOrEqual(100);
    expect(incompletePriority({ ...base, risk_score: null }, undefined, NOW).score).toBe(incompletePriority({ ...base, risk_score: 50 }, undefined, NOW).score);
  });
});

describe('historyByPhone and sortByPriority', () => {
  it('counts delivered and failed orders per phone, ignoring deleted and open ones', () => {
    const h = historyByPhone([
      { customer_phone: '1', status: 'delivered' }, { customer_phone: '1', status: 'cancelled' }, { customer_phone: '1', status: 'delivered', is_deleted: true },
      { customer_phone: '1', status: 'pending' }, { customer_phone: '2', status: 'returned' },
    ]);
    expect(h.get('1')).toEqual({ delivered: 1, failed: 1 });
    expect(h.get('2')).toEqual({ delivered: 0, failed: 1 });
  });
  it('sorts the best first and newest first on ties', () => {
    const rows = [
      { ...base, customer_phone: 'a', total: 200, id: 'a' },
      { ...base, customer_phone: 'b', total: 5000, id: 'b' },
      { ...base, customer_phone: 'c', total: 200, id: 'c', created_at: '2026-12-28T05:30:00Z' },
    ];
    expect(sortByPriority(rows, new Map(), NOW).map((r) => r.id)).toEqual(['b', 'c', 'a']);
  });
});
