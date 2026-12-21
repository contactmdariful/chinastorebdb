// Offline fixture bridge only. No provider/Supabase client and no deployed entrypoint imports.
import { createCourierSyncSafetyHandler, type SyncSafetyAdapters } from './courierSyncSafety';
import { normalizeSteadfastHistory, type HistoryEvent } from './steadfastHistory';
import { trackingStatusKind } from './steadfastTrackingView';

export interface FixtureLease { orderId: string; consignmentId: string; token: string }
export interface FixtureObservation { observationId: string; history: unknown }
export interface OfflineHistoryPorts {
  verifyInternal: SyncSafetyAdapters['verifyInternal'];
  verifyStaffBearer: SyncSafetyAdapters['verifyStaffBearer'];
  readGate: SyncSafetyAdapters['readGate'];
  claim(input: { accountId: string; generation: string; orderIds: string[]; signal: AbortSignal }): Promise<FixtureLease[]>;
  loadFixture(input: { accountId: string; orderId: string; consignmentId: string; signal: AbortSignal }): Promise<FixtureObservation>;
  save(input: { accountId: string; orderId: string; generation: string; token: string; observationId: string; payload: { events: HistoryEvent[] }; signal: AbortSignal }): Promise<{ recorded: boolean }>;
  readback(input: { accountId: string; orderId: string; observationId: string; signal: AbortSignal }): Promise<unknown>;
}
const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
function boundedJson(value: unknown): string {
  const text = JSON.stringify(value);
  if (!text || new TextEncoder().encode(text).byteLength > 131072) throw new Error('fixture_budget');
  return text;
}
function canonical(value: unknown): string {
  if (Array.isArray(value)) return '[' + value.map(canonical).join(',') + ']';
  if (value !== null && typeof value === 'object') {
    const r = value as Record<string, unknown>;
    return '{' + Object.keys(r).sort().map(k => JSON.stringify(k) + ':' + canonical(r[k])).join(',') + '}';
  }
  return JSON.stringify(value) ?? '';
}
export function buildOfflineStoredHistoryView(payload: unknown, consignmentId: string, rawStatus: unknown) {
  boundedJson(payload);
  if (payload === null || typeof payload !== 'object' || !('events' in payload) || !Array.isArray(payload.events))
    throw new Error('invalid_stored_history');
  const events: unknown[] = payload.events;
  const tracking = events.map((event: unknown) => {
    if (event === null || typeof event !== 'object') throw new Error('invalid_stored_event');
    const e = event as Record<string, unknown>;
    return { id: e.sourceEventId, consignment_id: e.consignmentId, text: e.message, tracking_type: e.providerType,
      created_at: e.providerEventAt, updated_at: e.providerUpdatedAt, deliveryman_id: e.deliverymanId, hide_sender: 0 };
  });
  const history = normalizeSteadfastHistory({ tracking }, consignmentId);
  // Unresolved timestamps cannot be reconstructed from a null time; preserve only the validated boolean.
  history.events.forEach((e, i) => {
    const original = events[i];
    if (original && typeof original === 'object' && 'timestampUnresolved' in original && typeof original.timestampUnresolved === 'boolean')
      e.timestampUnresolved = original.timestampUnresolved;
  });
  if (history.result !== 'ok' || canonical(payload) !== canonical({ events: history.events }))
    throw new Error('stored_history_requires_review');
  return { history, statusKind: trackingStatusKind(rawStatus), currentStatusTimestamp: null,
    pickupVerified: false, hub: null, rider: null, providerVerified: false };
}
export function createOfflineHistoryWorkflow(ports: OfflineHistoryPorts, timeoutMs = 20000) {
  return (request: Request): Promise<Response> => {
    // Private maps are request-scoped; simultaneous requests cannot exchange account/lease state.
    const claims = new Map<string, { lease: FixtureLease; generation: string }>();
    const observations = new Map<string, { observationId: string; payload: { events: HistoryEvent[] } }>();
    const key = (account: string, order: string) => `${account}:${order}`;
    const adapters: SyncSafetyAdapters = {
      verifyInternal: req => ports.verifyInternal(req),
      verifyStaffBearer: token => ports.verifyStaffBearer(token),
      readGate: account => ports.readGate(account),
      async claimOrders(input) {
        // No implicit cron scan: the real bounded cron contract is still unverified.
        if (input.orderIds === null) throw new Error('offline_explicit_scope_required');
        const leases = await ports.claim({ ...input, orderIds: [...input.orderIds] });
        if (input.signal.aborted || leases.length > 5 || new Set(leases.map(l => l.orderId)).size !== leases.length)
          throw new Error('claim_scope');
        for (const lease of leases) {
          if (!input.orderIds.includes(lease.orderId) || !UUID.test(lease.token) ||
            typeof lease.consignmentId !== 'string' || !lease.consignmentId.trim() || lease.consignmentId.length > 100)
            throw new Error('claim_scope');
          claims.set(key(input.accountId, lease.orderId), { lease: { ...lease }, generation: input.generation });
        }
        return leases.map(l => l.orderId);
      },
      async lookupOrder(input) {
        const claimed = claims.get(key(input.accountId, input.orderId));
        if (!claimed || input.signal.aborted) throw new Error('missing_claim');
        const fixture = await ports.loadFixture({ ...input, consignmentId: claimed.lease.consignmentId });
        if (input.signal.aborted || !UUID.test(fixture.observationId)) throw new Error('fixture_identity');
        boundedJson(fixture.history);
        const normalized = normalizeSteadfastHistory(fixture.history, claimed.lease.consignmentId);
        // Do not silently persist a partial/quarantined result as complete history.
        if (normalized.result !== 'ok') throw new Error('history_requires_review');
        const payload = { events: normalized.events };
        boundedJson(payload);
        observations.set(key(input.accountId, input.orderId), { observationId: fixture.observationId, payload });
        return payload;
      },
      async persistObservation(input) {
        const k = key(input.accountId, input.orderId), claim = claims.get(k), observation = observations.get(k);
        if (!claim || !observation || claim.generation !== input.generation || input.signal.aborted)
          return { recorded: false };
        const saved = await ports.save({ ...input, token: claim.lease.token, ...observation });
        if (!saved.recorded || input.signal.aborted) return { recorded: false };
        const stored = await ports.readback({ accountId: input.accountId, orderId: input.orderId,
          observationId: observation.observationId, signal: input.signal });
        // PostgreSQL JSONB reorders object keys; compare structural content, not serialization order.
        boundedJson(stored);
        return { recorded: !input.signal.aborted && canonical(stored) === canonical(observation.payload) };
      },
    };
    return createCourierSyncSafetyHandler(adapters, timeoutMs)(request);
  };
}