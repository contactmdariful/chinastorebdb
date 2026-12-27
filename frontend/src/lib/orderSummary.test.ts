import { describe, expect, it } from 'vitest';
import { countOrders, type OrderSummaryRow } from './orderSummary';

const row = (i: number, status: string, extra: Partial<OrderSummaryRow> = {}): OrderSummaryRow => ({
  id: `o${i}`, order_number: `${i}`, customer_name: `C${i}`, customer_phone: `01${i}`,
  status, created_at: '2026-11-17T10:00:00Z', ...extra,
});
const noFilters = { search: '', status: 'all', advancePayment: 'all', stage: 'all' };

describe('order counters', () => {
  it('returns the exact final total in one step, not a "50+" partial', () => {
    const rows = [
      ...Array.from({ length: 115 }, (_, i) => row(i, i < 17 ? 'shipped' : 'delivered')),
      row(900, 'abandoned'),
    ];
    const counts = countOrders(rows, noFilters);
    expect(counts.active).toBe(115);
    expect(counts.incomplete).toBe(1);
    expect(counts.stages.all).toBe(115);
    expect(counts.stages.courier_unknown).toBe(17);
    expect(counts.stages.in_transit).toBe(0);
    expect(counts.stages.new).toBe(0);
  });
  it('applies the same filters as the visible Active rows', () => {
    const rows = [row(1, 'pending'), row(2, 'shipped'), row(3, 'shipped', { customer_name: 'Tasmina' })];
    expect(countOrders(rows, { ...noFilters, stage: 'courier_unknown' }).active).toBe(2);
    expect(countOrders(rows, { ...noFilters, stage: 'in_transit' }).active).toBe(0);
    expect(countOrders(rows, { ...noFilters, search: 'tasm' }).active).toBe(1);
  });
  it('filters Delivered by the delivery day, not the order day', () => {
    const rows = [
      row(1, 'delivered', { created_at: '2026-12-20T05:00:00Z', delivered_at: '2026-12-26T09:00:00Z' }),
      row(2, 'delivered', { created_at: '2026-12-26T05:00:00Z', delivered_at: '2026-12-28T09:00:00Z' }),
      row(3, 'pending', { created_at: '2026-12-26T05:00:00Z' }),
    ];
    const day = new Date('2026-12-26T12:00:00+06:00');
    const f = { ...noFilters, stage: 'delivered', start: day, end: day };
    expect(countOrders(rows, f).active).toBe(1);
    // other queues still use the order day
    expect(countOrders(rows, { ...noFilters, stage: 'all', start: day, end: day }).active).toBe(2);
  });
});
