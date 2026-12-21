import { describe, it, expect, vi } from 'vitest';
import { createPurchaseBatcher, type PurchaseState } from './metaPurchaseStatus';
describe('private Purchase reads', () => {
  it('batches 55 orders sequentially as 50 and 5, never across accounts', async () => {
    let active = 0; let max = 0;
    const fetcher = vi.fn(async (_user: string, ids: string[]) => {
      active++; max = Math.max(max, active); await new Promise(r => setTimeout(r, 1)); active--;
      return ids.map(order_id => ({ order_id, state: 'queued', attempts: 0, can_retry: false } as PurchaseState));
    });
    const read = createPurchaseBatcher(fetcher);
    const result = await Promise.all(Array.from({ length: 55 }, (_, i) => read('account1', String(i))));
    expect(result).toHaveLength(55); expect(fetcher.mock.calls.map(c => c[1].length)).toEqual([50, 5]); expect(max).toBe(1);
    await read('account2', '1'); expect(fetcher.mock.calls[2][0]).toBe('account2');
  });
  it('rejects missing or failed server states instead of fabricating success', async () => {
    const read = createPurchaseBatcher(async () => []);
    await expect(read('account', 'order')).rejects.toThrow('unavailable');
    const failing = createPurchaseBatcher(async () => { throw new Error('denied'); });
    await expect(failing('account', 'order')).rejects.toThrow('denied');
  });
});