export interface SyncBatchResult {
  index: number; size: number; checked: number; updated: number; skipped: number; errors: number;
  state: 'done' | 'failed'; message?: string;
}
export interface SyncProgress { totalOrders: number; totalBatches: number; batches: SyncBatchResult[]; running: boolean; stoppedReason?: string }

type Invoke = (ids: string[]) => Promise<{ data: unknown; error: { message: string; context?: { status?: number } } | null }>;

// One call checks up to 25 parcels; the function looks up 4 at a time inside its 90 s budget.
export const SYNC_BATCH_SIZE = 25;
export const SYNC_PAUSE_MS = 1500;

/** Sequential, small batches with a pause; stops at the first capacity/server failure so it never piles on load. */
export async function runCourierSyncBatches(ids: string[], invoke: Invoke, onProgress: (p: SyncProgress) => void,
  opts: { batchSize?: number; pauseMs?: number; sleep?: (ms: number) => Promise<void> } = {}): Promise<SyncProgress> {
  const size = opts.batchSize ?? SYNC_BATCH_SIZE;
  const sleep = opts.sleep ?? ((ms: number) => new Promise<void>((r) => setTimeout(r, ms)));
  const progress: SyncProgress = { totalOrders: ids.length, totalBatches: Math.ceil(ids.length / size), batches: [], running: true };
  onProgress({ ...progress, batches: [] });
  for (let i = 0, n = 0; i < ids.length; i += size, n++) {
    if (n > 0) await sleep(opts.pauseMs ?? SYNC_PAUSE_MS);
    const chunk = ids.slice(i, i + size);
    let res: Awaited<ReturnType<Invoke>>;
    try { res = await invoke(chunk); } catch (e) { res = { data: null, error: { message: e instanceof Error ? e.message : 'Network error' } }; }
    if (res.error) {
      const capacity = res.error.context?.status === 546;
      const message = capacity ? 'Server ran out of capacity' : res.error.message;
      progress.batches.push({ index: n + 1, size: chunk.length, checked: 0, updated: 0, skipped: 0, errors: chunk.length, state: 'failed', message });
      progress.running = false;
      progress.stoppedReason = capacity ? 'Stopped to avoid overloading the server. Try again in a minute.' : `Stopped: ${message}`;
      onProgress({ ...progress, batches: [...progress.batches] });
      return progress;
    }
    const r = (res.data ?? {}) as { checked?: number; updated?: number; skipped?: number; errors?: unknown[] };
    progress.batches.push({ index: n + 1, size: chunk.length, checked: r.checked ?? 0, updated: r.updated ?? 0, skipped: r.skipped ?? 0, errors: r.errors?.length ?? 0, state: 'done' });
    onProgress({ ...progress, batches: [...progress.batches] });
  }
  progress.running = false;
  onProgress({ ...progress, batches: [...progress.batches] });
  return progress;
}
