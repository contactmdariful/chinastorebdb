import { describe, expect, it } from 'vitest';
import { nextOrderChunk, orderChunkRange, orderDisplayPage } from './orderLoading';

describe('progressive order loading', () => {
  it('fetches non-overlapping inclusive chunks without imposing a total order limit', () => {
    expect(orderChunkRange(0)).toEqual({ from: 0, to: 49 });
    expect(orderChunkRange(1)).toEqual({ from: 50, to: 99 });
    expect(orderChunkRange(100)).toEqual({ from: 5000, to: 5049 });
  });
  it('continues on full chunks and stops on the final short chunk', () => {
    expect(nextOrderChunk(Array(50), [Array(50), Array(50)])).toBe(2);
    expect(nextOrderChunk(Array(49), [Array(50), Array(49)])).toBeUndefined();
  });
  it('renders pages without dropping or repeating orders', () => {
    const orders = Array.from({ length: 123 }, (_, i) => i);
    expect(orderDisplayPage(orders, 0)).toEqual(orders.slice(0, 50));
    expect(orderDisplayPage(orders, 1)).toEqual(orders.slice(50, 100));
    expect(orderDisplayPage(orders, 2)).toEqual(orders.slice(100));
  });
  it('select-all covers only the visible page, never orders on other pages', () => {
    const orders = Array.from({ length: 123 }, (_, i) => ({ id: `order-${i}` }));
    const pageIds = orderDisplayPage(orders, 0).map((o) => o.id);
    expect(pageIds).toHaveLength(50);
    expect(pageIds).not.toContain('order-50');
    expect(pageIds).not.toContain('order-122');
  });
});