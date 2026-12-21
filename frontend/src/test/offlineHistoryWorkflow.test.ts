import { afterEach, describe, expect, it, vi } from 'vitest';
import { createOfflineHistoryWorkflow, buildOfflineStoredHistoryView, type OfflineHistoryPorts } from '../../.lovable/staging/courier-ops-3c-ext/functions/_shared/offlineHistoryWorkflow';
import { normalizeSteadfastHistory } from '../../.lovable/staging/courier-ops-3c-ext/functions/_shared/steadfastHistory';
import { historyFixture } from '../../.lovable/staging/courier-ops-3c-ext/tests/fixtures/steadfastHistory';
const O = '10000000-0000-0000-0000-000000000001', T = '20000000-0000-0000-0000-000000000001';
const request = () => new Request('http://localhost/offline', { method: 'POST', headers: { authorization: 'Bearer synthetic', 'Content-Type': 'application/json' }, body: JSON.stringify({ order_ids: [O] }) });
function ports() {
  let stored: unknown;
  const p: OfflineHistoryPorts = {
    verifyInternal: vi.fn(async () => null),
    verifyStaffBearer: vi.fn(async () => ({ accountId: 'synthetic-account', userId: 'synthetic-staff', canSyncOrders: true })),
    readGate: vi.fn(async () => ({ enabled: true, generation: '2' })),
    claim: vi.fn(async () => [{ orderId: O, consignmentId: 'synthetic-parcel-1', token: T }]),
    loadFixture: vi.fn(async () => ({ observationId: T, history: historyFixture })),
    save: vi.fn(async i => { stored = structuredClone(i.payload); return { recorded: true }; }),
    readback: vi.fn(async () => stored),
  };
  return p;
}
afterEach(() => vi.unstubAllGlobals());
describe('offline fixture history → trusted lease → fenced save → readback bridge', () => {
  it('carries the original generation, lease and normalized truthful fields through saving', async () => {
    const p = ports(); expect((await createOfflineHistoryWorkflow(p)(request())).status).toBe(200);
    expect(p.claim).toHaveBeenCalledWith(expect.objectContaining({ generation: '2', orderIds: [O] }));
    expect(p.save).toHaveBeenCalledWith(expect.objectContaining({ token: T, generation: '2', observationId: T, payload: { events: [expect.objectContaining({ pickupVerified: false, location: null, riderName: null, riderPhone: null, riderNote: null })] } }));
    expect(p.readback).toHaveBeenCalledOnce();
  });
  it('accepts JSONB key reordering on real readback', async () => {
    const p = ports(); const original = p.save;
    p.save = async i => { await original(i); p.readback = async () => ({ events: i.payload.events.map(e => Object.fromEntries(Object.entries(e).reverse())) }); return { recorded: true }; };
    expect((await createOfflineHistoryWorkflow(p)(request())).status).toBe(200);
  });
  it('cannot report success when the saved row is missing or differs', async () => {
    for (const value of [null, { events: [] }]) {
      const p = ports(); p.readback = vi.fn(async () => value);
      expect((await createOfflineHistoryWorkflow(p)(request())).status).toBe(409);
    }
  });
  it('rejects wrong parcel or hidden history before saving', async () => {
    for (const change of [{ consignment_id: 'wrong' }, { hide_sender: 1 }]) {
      const p = ports(); p.loadFixture = vi.fn(async () => ({ observationId: T, history: { tracking: [{ ...historyFixture.tracking[0], ...change }] } }));
      expect((await createOfflineHistoryWorkflow(p)(request())).status).toBe(503); expect(p.save).not.toHaveBeenCalled();
    }
  });
  it('rejects oversized source data before normalization or saving', async () => {
    const p = ports(); p.loadFixture = vi.fn(async () => ({ observationId: T, history: { tracking: [], ignored: 'x'.repeat(131072) } }));
    expect((await createOfflineHistoryWorkflow(p)(request())).status).toBe(503); expect(p.save).not.toHaveBeenCalled();
  });
  it('rejects invalid lease tokens before loading a fixture', async () => {
    const p = ports(); p.claim = vi.fn(async () => [{ orderId: O, consignmentId: 'synthetic-parcel-1', token: 'bad' }]);
    expect((await createOfflineHistoryWorkflow(p)(request())).status).toBe(503); expect(p.loadFixture).not.toHaveBeenCalled();
  });
  it('does not scan when an internal request lacks explicit order scope', async () => {
    const p = ports(); p.verifyInternal = vi.fn(async () => ({ accountId: 'synthetic-account' }));
    expect((await createOfflineHistoryWorkflow(p)(new Request('http://localhost/offline'))).status).toBe(503); expect(p.claim).not.toHaveBeenCalled();
  });
  it('does not leak a failed store exception or claim it was recorded', async () => {
    const p = ports(); p.save = vi.fn(async () => { throw new Error('synthetic-private-diagnostic'); });
    const r = await createOfflineHistoryWorkflow(p)(request()); expect(r.status).toBe(503);
    expect(await r.text()).not.toContain('synthetic-private-diagnostic'); expect(p.readback).not.toHaveBeenCalled();
  });
  it('stops before save after the gate switches OFF during fixture loading', async () => {
    const p = ports(); const load = p.loadFixture;
    p.loadFixture = async i => { p.readGate = async () => ({ enabled: false, generation: '3' }); return load(i); };
    expect((await createOfflineHistoryWorkflow(p)(request())).status).toBe(409); expect(p.save).not.toHaveBeenCalled();
  });
  it('performs no network calls, bookings, messages or status mutations', async () => {
    const blocked = vi.fn(async () => { throw new Error('offline'); }); vi.stubGlobal('fetch', blocked);
    const p = ports(); expect((await createOfflineHistoryWorkflow(p)(request())).status).toBe(200); expect(blocked).not.toHaveBeenCalled();
  });
  it('saved pending history is not pickup proof and does not invent a rider or current hub', () => {
    const payload = { events: normalizeSteadfastHistory(historyFixture,'synthetic-parcel-1').events };
    const view = buildOfflineStoredHistoryView(payload,'synthetic-parcel-1','pending');
    expect(view).toMatchObject({ statusKind: 'pending', pickupVerified:false, hub:null, rider:null, providerVerified:false, currentStatusTimestamp:null });
    expect(view.history.events[0]?.timestampUnresolved).toBe(true);
  });
  it('a changed saved parcel identity cannot be displayed as the requested parcel', () => {
    const payload = { events: normalizeSteadfastHistory(historyFixture,'synthetic-parcel-1').events };
    expect(() => buildOfflineStoredHistoryView(payload,'other-parcel','pending')).toThrow('stored_history_requires_review');
  });
  it('forged saved pickup/hub/rider fields cannot pass through the view', () => {
    const event = normalizeSteadfastHistory(historyFixture,'synthetic-parcel-1').events[0];
    for (const changed of [{pickupVerified:true},{location:'invented hub'},{riderName:'invented rider'}])
      expect(() => buildOfflineStoredHistoryView({events:[{...event,...changed}]},'synthetic-parcel-1','pending')).toThrow('stored_history_requires_review');
  });
  it('readback timeout cannot claim success even after saving completed', async () => {
    const p = ports(); p.readback = vi.fn(() => new Promise(() => undefined));
    const r = await createOfflineHistoryWorkflow(p,40)(request());
    expect(r.status).toBe(504); expect(await r.json()).toMatchObject({reconcile_before_retry:true}); expect(p.save).toHaveBeenCalledOnce();
  });
});