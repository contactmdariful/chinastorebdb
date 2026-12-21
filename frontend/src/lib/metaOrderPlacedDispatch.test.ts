import { describe, expect, it, vi } from 'vitest';
import { drainMeta, type Job } from '../../.lovable/staging/meta-phase2/functions/_shared/metaWorker';
import { NOTICE_VERSION } from './metaPolicy';
import { retainOrderPlacedDispatch, wakeOrderPlacedWorker } from '../../.lovable/staging/meta-phase2/functions/_shared/metaOrderPlacedDispatch';

const saved = { success: true, idempotent: false, orderId: 'synthetic-001', orderPlacedEventId: 'order_synthetic-001', total: 3499 };
describe('post-commit server OrderPlaced wakeup', () => {
  it('retained wakeup dispatches the committed worker snapshot without a browser success handler', async () => {
    const consent = { id: 'synthetic', version: 1, advertising: true, matching: true, withdrawn: false, gpc: false, notice_version: NOTICE_VERSION, expires_at: '2099-01-01' };
    const job: Job = { id: 'synthetic-job', lease_token: 'synthetic-lease', attempts: 1, mode: 'live', event_name: 'OrderPlaced', event_id: 'order_synthetic-001', occurred_at: '2026-11-23T05:00:00Z', source_url: 'https://chinastorebdb.com/checkout', custom_data: { value: 3499, currency: 'BDT', content_ids: ['synthetic-product'], num_items: 1 }, consent };
    const context = { latest: consent, matching: { client_user_agent: 'Synthetic QA', client_ip_address: '192.0.2.1' }, orderStatus: 'pending', deleted: false, enabled: true };
    const send = vi.fn(async (_payload: unknown, _mode: 'live' | 'test') => ({ success: true, http_status: 200, retryable: false, retry_after_ms: 0, response: { events_received: 1 } }));
    const tasks: Promise<void>[] = [];
    retainOrderPlacedDispatch(saved, async () => { await drainMeta({ claim: async () => [job], context: async () => context, finish: async () => true }, send, Date.parse('2026-11-23T05:01:00Z')); }, task => tasks.push(task));
    await tasks[0];
    expect(send).toHaveBeenCalledTimes(1);
    expect(send.mock.calls[0]?.[0]).toMatchObject({ event_name: 'OrderPlaced', event_id: 'order_synthetic-001', custom_data: { value: 3499, currency: 'BDT' } });
  });
  it('retains dispatch with the exact order_<order id> identity without awaiting it', async () => {
    const tasks: Promise<void>[] = [];
    let finish: (() => void) | undefined;
    const wake = vi.fn(() => new Promise<void>(resolve => { finish = resolve; }));
    expect(retainOrderPlacedDispatch(saved, wake, task => tasks.push(task))).toBeUndefined();
    await Promise.resolve();
    expect(wake).toHaveBeenCalledTimes(1);
    expect(tasks).toHaveLength(1);
    finish?.(); await tasks[0];
  });
  it('does not send for failed, unqueued or differently identified orders', async () => {
    const wake = vi.fn();
    for (const result of [null, { ...saved, success: false }, { ...saved, orderPlacedEventId: null }, { ...saved, orderPlacedEventId: 'order_wrong' }]) retainOrderPlacedDispatch(result, wake);
    await Promise.resolve(); expect(wake).not.toHaveBeenCalled();
  });
  it('swallows tracking failure and logs no exception or customer fields', async () => {
    const log = vi.fn(); const tasks: Promise<void>[] = [];
    retainOrderPlacedDispatch(saved, () => { throw new Error('private data'); }, task => tasks.push(task), log);
    await tasks[0]; expect(log).toHaveBeenCalledWith(); expect(saved.total).toBe(3499);
  });
  it('idempotent checkout can wake the same durable identity, never a new event', async () => {
    const wake = vi.fn(async () => {}); const tasks: Promise<void>[] = [];
    retainOrderPlacedDispatch({ ...saved, idempotent: true }, wake, task => tasks.push(task));
    await tasks[0]; expect(wake).toHaveBeenCalledWith();
  });
  it('calls only the service wake RPC with no event payload or test code', async () => {
    const fetcher = vi.fn(async () => new Response('{}'));
    await wakeOrderPlacedWorker('https://backend.invalid', 'synthetic-key', fetcher);
    const [url, init] = fetcher.mock.calls[0] as unknown as [string, RequestInit];
    expect(url).toBe('https://backend.invalid/rest/v1/rpc/wake_meta_worker');
    expect(init.body).toBe('{}'); expect(init.signal).toBeInstanceOf(AbortSignal);
  });
  it('rejects failed wakeups for the safe wrapper to swallow', async () => {
    await expect(wakeOrderPlacedWorker('https://backend.invalid', 'synthetic-key', async () => new Response('{}', { status: 503 }))).rejects.toThrow('meta_wakeup_failed');
  });
});