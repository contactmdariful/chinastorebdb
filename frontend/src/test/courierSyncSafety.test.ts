import { describe, expect, it, vi } from 'vitest';
import { createCourierSyncSafetyHandler, SYNC_BATCH_LIMIT, SYNC_BODY_LIMIT, type SyncSafetyAdapters } from '../../.lovable/staging/courier-ops-3c-ext/functions/_shared/courierSyncSafety';
const A = '10000000-0000-0000-0000-000000000001';
const B = '10000000-0000-0000-0000-000000000002';
const request = (body: unknown = { order_ids: [A] }, headers: Record<string, string> = { authorization: 'Bearer synthetic-staff' }) => new Request('http://localhost/sync', { method: 'POST', headers: { 'Content-Type': 'application/json', ...headers }, body: JSON.stringify(body) });
function deps(): SyncSafetyAdapters {
  return {
    verifyInternal: vi.fn(async () => null),
    verifyStaffBearer: vi.fn(async () => ({ accountId: 'synthetic-account', userId: 'synthetic-staff', canSyncOrders: true })),
    readGate: vi.fn(async () => ({ enabled: true, generation: 'generation-1' })),
    claimOrders: vi.fn(async () => [A]), lookupOrder: vi.fn(async () => ({ rawStatus: 'pending' })),
    persistObservation: vi.fn(async () => ({ recorded: true })),
  };
}
function noWork(d: SyncSafetyAdapters) {
  expect(d.claimOrders).not.toHaveBeenCalled(); expect(d.lookupOrder).not.toHaveBeenCalled(); expect(d.persistObservation).not.toHaveBeenCalled();
}
describe('staged guarded courier request flow — all adapters local mocks', () => {
  it('preflight invokes no caller, gate or business adapter', async () => {
    const d = deps(); const r = await createCourierSyncSafetyHandler(d)(new Request('http://localhost/sync', { method: 'OPTIONS' }));
    expect(r.status).toBe(204); expect(d.verifyInternal).not.toHaveBeenCalled(); expect(d.readGate).not.toHaveBeenCalled(); noWork(d);
  });
  it('anonymous callers cannot trigger lookup or broad scanning', async () => {
    const d = deps(); expect((await createCourierSyncSafetyHandler(d)(request({}, {}))).status).toBe(401); noWork(d);
  });
  it('expired/invalid tokens fail closed', async () => {
    const d = deps(); d.verifyStaffBearer = vi.fn(async () => null);
    expect((await createCourierSyncSafetyHandler(d)(request())).status).toBe(401); noWork(d);
  });
  it('valid identity without server permission is denied', async () => {
    const d = deps(); d.verifyStaffBearer = vi.fn(async () => ({ accountId: 'synthetic-account', userId: 'synthetic-user', canSyncOrders: false }));
    expect((await createCourierSyncSafetyHandler(d)(request())).status).toBe(403); noWork(d);
  });
  it('verifier failure does not leak exception data or start work', async () => {
    const d = deps(); d.verifyStaffBearer = vi.fn(async () => { throw new Error('synthetic-private-error'); });
    const r = await createCourierSyncSafetyHandler(d)(request()); expect(r.status).toBe(503); expect(await r.text()).not.toContain('synthetic-private-error'); noWork(d);
  });
  it('client role/account claims do not authorize or broaden scope', async () => {
    const d = deps(); expect((await createCourierSyncSafetyHandler(d)(request({ order_ids: [A], role: 'super_admin', accountId: 'other' }))).status).toBe(400); noWork(d);
  });
  it('OFF blocks new work after valid authentication', async () => {
    const d = deps(); d.readGate = vi.fn(async () => ({ enabled: false, generation: 'generation-1' }));
    expect((await createCourierSyncSafetyHandler(d)(request())).status).toBe(503); noWork(d);
  });
  it('missing gate fails closed', async () => {
    const d = deps(); d.readGate = vi.fn(async () => null);
    expect((await createCourierSyncSafetyHandler(d)(request())).status).toBe(503); noWork(d);
  });
  it('empty/malformed manual scopes are never converted to all orders', async () => {
    for (const body of [{}, { order_ids: [] }, { order_ids: ['bad-id'] }, { order_ids: null }]) {
      const d = deps(); expect((await createCourierSyncSafetyHandler(d)(request(body))).status).toBe(400); noWork(d);
    }
  });
  it('duplicate IDs are rejected rather than silently filtered', async () => {
    const d = deps(); expect((await createCourierSyncSafetyHandler(d)(request({ order_ids: [A, A] }))).status).toBe(400); noWork(d);
  });
  it('manual requests larger than five orders never start a batch', async () => {
    const d = deps(); expect(SYNC_BATCH_LIMIT).toBe(5);
    expect((await createCourierSyncSafetyHandler(d)(request({ order_ids: Array(6).fill(A) }))).status).toBe(400); noWork(d);
  });
  it('bounds actual body bytes even when Content-Length is absent', async () => {
    const d = deps(); expect(SYNC_BODY_LIMIT).toBe(4096);
    expect((await createCourierSyncSafetyHandler(d)(request({ order_ids: [A], extra: 'x'.repeat(4096) }))).status).toBe(413);
    expect(d.verifyInternal).not.toHaveBeenCalled(); noWork(d);
  });
  it('preserves exact bounded bytes for the internal signature verifier', async () => {
    const d = deps(); const raw = ` { "order_ids" : ["${A}"] } `;
    d.verifyInternal = vi.fn(async req => {
      expect(await req.text()).toBe(raw);
      return { accountId: 'synthetic-account' };
    });
    const r = await createCourierSyncSafetyHandler(d)(new Request('http://localhost/sync', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: raw }));
    expect(r.status).toBe(200);
  });
  it('invalid JSON and non-JSON content are rejected', async () => {
    for (const [body, type, status] of [['{', 'application/json', 400], ['{}', 'text/plain', 415]] as const) {
      const d = deps(); const r = await createCourierSyncSafetyHandler(d)(new Request('http://localhost/sync', { method: 'POST', headers: { authorization: 'Bearer synthetic-staff', 'Content-Type': type }, body }));
      expect(r.status).toBe(status); noWork(d);
    }
  });
  it('GET is never an unauthenticated manual sync', async () => {
    const d = deps(); expect((await createCourierSyncSafetyHandler(d)(new Request('http://localhost/sync'))).status).toBe(401); noWork(d);
  });
  it('only a trusted internal verifier permits a scoped server claim', async () => {
    const d = deps(); d.verifyInternal = vi.fn(async () => ({ accountId: 'synthetic-account' }));
    const r = await createCourierSyncSafetyHandler(d)(new Request('http://localhost/sync'));
    expect(r.status).toBe(200); expect(d.verifyStaffBearer).not.toHaveBeenCalled();
    expect(d.claimOrders).toHaveBeenCalledWith(expect.objectContaining({ accountId: 'synthetic-account', orderIds: null, limit: 5 }));
  });
  it('a valid bounded manual request reads back exactly one recorded observation', async () => {
    const d = deps(); const r = await createCourierSyncSafetyHandler(d)(request());
    expect(await r.json()).toEqual({ success: true, checked: 1, recorded: 1 });
    expect(d.claimOrders).toHaveBeenCalledWith(expect.objectContaining({ orderIds: [A], limit: 5 }));
    expect(d.persistObservation).toHaveBeenCalledWith(expect.objectContaining({ accountId: 'synthetic-account', orderId: A, generation: 'generation-1' }));
  });
  it('server claims cannot escape the approved manual order scope', async () => {
    const d = deps(); d.claimOrders = vi.fn(async () => [B]);
    expect((await createCourierSyncSafetyHandler(d)(request())).status).toBe(409); expect(d.lookupOrder).not.toHaveBeenCalled(); expect(d.persistObservation).not.toHaveBeenCalled();
  });
  it('a loader cannot mutate its input to broaden the original manual scope', async () => {
    const d = deps(); d.claimOrders = vi.fn(async input => { input.orderIds?.splice(0, 1, B); return [B]; });
    expect((await createCourierSyncSafetyHandler(d)(request())).status).toBe(409);
    expect(d.lookupOrder).not.toHaveBeenCalled();
  });
  it('a mutable loader result cannot add orders after validation', async () => {
    const d = deps(); const claimed = [A]; d.claimOrders = vi.fn(async () => claimed);
    d.lookupOrder = vi.fn(async () => { claimed.push(B); return {}; });
    const r = await createCourierSyncSafetyHandler(d)(request());
    expect(await r.json()).toEqual({ success: true, checked: 1, recorded: 1 });
    expect(d.lookupOrder).toHaveBeenCalledTimes(1);
  });
  it('OFF during lookup prevents subsequent persistence', async () => {
    const d = deps(); let enabled = true; d.readGate = vi.fn(async () => ({ enabled, generation: 'generation-1' }));
    d.lookupOrder = vi.fn(async () => { enabled = false; return { rawStatus: 'pending' }; });
    expect((await createCourierSyncSafetyHandler(d)(request())).status).toBe(409); expect(d.persistObservation).not.toHaveBeenCalled();
  });
  it('generation change during lookup fences the late observation', async () => {
    const d = deps(); let generation = 'generation-1'; d.readGate = vi.fn(async () => ({ enabled: true, generation }));
    d.lookupOrder = vi.fn(async () => { generation = 'generation-2'; return {}; });
    expect((await createCourierSyncSafetyHandler(d)(request())).status).toBe(409); expect(d.persistObservation).not.toHaveBeenCalled();
  });
  it('a mutable cached gate cannot rewrite the original generation snapshot', async () => {
    const d = deps(); const gate = { enabled: true, generation: 'generation-1' };
    d.readGate = vi.fn(async () => gate);
    d.lookupOrder = vi.fn(async () => { gate.generation = 'generation-2'; return {}; });
    expect((await createCourierSyncSafetyHandler(d)(request())).status).toBe(409);
    expect(d.persistObservation).not.toHaveBeenCalled();
  });
  it('a stop after first persistence prevents the next order lookup', async () => {
    const d = deps(); let enabled = true; d.readGate = vi.fn(async () => ({ enabled, generation: 'generation-1' }));
    d.claimOrders = vi.fn(async () => [A, B]); d.persistObservation = vi.fn(async () => { enabled = false; return { recorded: true }; });
    expect((await createCourierSyncSafetyHandler(d)(request({ order_ids: [A, B] }))).status).toBe(409);
    expect(d.lookupOrder).toHaveBeenCalledTimes(1); expect(d.persistObservation).toHaveBeenCalledTimes(1);
  });
  it('failed fenced persistence cannot return success', async () => {
    const d = deps(); d.persistObservation = vi.fn(async () => ({ recorded: false }));
    expect((await createCourierSyncSafetyHandler(d)(request())).status).toBe(409);
  });
  it('timeout aborts the signal and prevents late post-lookup persistence', async () => {
    vi.useFakeTimers();
    try {
      const d = deps(); let resolveLookup: ((value: unknown) => void) | undefined;
      d.lookupOrder = vi.fn(() => new Promise(resolve => { resolveLookup = resolve; }));
      const pending = createCourierSyncSafetyHandler(d, 10)(request());
      await vi.advanceTimersByTimeAsync(11);
      expect((await pending).status).toBe(504);
      expect(d.lookupOrder).toHaveBeenCalledTimes(1);
      expect(resolveLookup).toBeTypeOf('function');
      expect(vi.mocked(d.lookupOrder).mock.calls[0]?.[0].signal.aborted).toBe(true);
      resolveLookup?.({ rawStatus: 'pending' }); await vi.advanceTimersByTimeAsync(1);
      expect(d.persistObservation).not.toHaveBeenCalled();
    } finally { vi.useRealTimers(); }
  });
});