import { describe, expect, it } from 'vitest';
import { createRequestGate } from '@/lib/requestGate';

describe('request gate', () => {
  it('runs at most the limit at once, in order, and passes results and errors through', async () => {
    const run = createRequestGate(2);
    let active = 0; let max = 0; const order: number[] = [];
    const task = (i: number, fail = false) => () => new Promise<number>((resolve, reject) => {
      active++; max = Math.max(max, active); order.push(i);
      setTimeout(() => { active--; fail ? reject(new Error(`e${i}`)) : resolve(i); }, 5);
    });
    const results = await Promise.allSettled([1, 2, 3, 4, 5].map(i => run(task(i, i === 3))));
    expect(max).toBe(2);
    expect(order).toEqual([1, 2, 3, 4, 5]);
    expect(results.map(r => r.status)).toEqual(['fulfilled', 'fulfilled', 'rejected', 'fulfilled', 'fulfilled']);
    expect((results[4] as PromiseFulfilledResult<number>).value).toBe(5);
  });
});
