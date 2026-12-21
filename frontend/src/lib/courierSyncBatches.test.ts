import { describe, it, expect, vi } from 'vitest';
import { runCourierSyncBatches } from './courierSyncBatches';
const ids = Array.from({ length: 12 }, (_, i) => `id${i}`);
const sleep = () => Promise.resolve();

describe('runCourierSyncBatches', () => {
  it('sends batches of 5 sequentially and reports each batch', async () => {
    const invoke = vi.fn(async (c: string[]) => ({ data: { checked: c.length, updated: 1, errors: [] }, error: null }));
    const seen: number[] = [];
    const p = await runCourierSyncBatches(ids, invoke, (x) => seen.push(x.batches.length), { sleep, batchSize: 5 });
    expect(invoke.mock.calls.map((c) => c[0].length)).toEqual([5, 5, 2]);
    expect(p.batches.map((b) => b.checked)).toEqual([5, 5, 2]);
    expect(p.running).toBe(false);
    expect(seen).toEqual([0, 1, 2, 3, 3]);
  });
  it('stops at the first 546 and sends no further batches', async () => {
    const invoke = vi.fn()
      .mockResolvedValueOnce({ data: { checked: 5 }, error: null })
      .mockResolvedValueOnce({ data: null, error: { message: 'x', context: { status: 546 } } });
    const p = await runCourierSyncBatches(ids, invoke, () => {}, { sleep, batchSize: 5 });
    expect(invoke).toHaveBeenCalledTimes(2);
    expect(p.batches[1].state).toBe('failed');
    expect(p.stoppedReason).toMatch(/overloading/);
  });
  it('sends up to 25 parcels per call by default (10 parcels = one call, no pauses)', async () => {
    const invoke = vi.fn(async (c: string[]) => ({ data: { checked: c.length }, error: null }));
    const pause = vi.fn(sleep);
    await runCourierSyncBatches(ids.slice(0, 10), invoke, () => {}, { sleep: pause });
    expect(invoke).toHaveBeenCalledTimes(1);
    expect(pause).not.toHaveBeenCalled();
  });
});
