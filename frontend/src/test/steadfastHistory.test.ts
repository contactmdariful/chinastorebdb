import { afterAll, beforeAll, describe, expect, it, vi } from 'vitest';
import { normalizeSteadfastHistory, HISTORY_EVENT_LIMIT } from '../../.lovable/staging/courier-ops-3c-ext/functions/_shared/steadfastHistory';
import { historyFixture } from '../../.lovable/staging/courier-ops-3c-ext/tests/fixtures/steadfastHistory';

const cid = 'synthetic-parcel-1';
const row = historyFixture.tracking[0];
const parse = (extra: Record<string, unknown> = {}) => normalizeSteadfastHistory({ tracking: [{ ...row, ...extra }] }, cid);
const blockedFetch = vi.fn(async () => { throw new Error('offline test network blocked'); });
beforeAll(() => vi.stubGlobal('fetch', blockedFetch));
afterAll(() => vi.unstubAllGlobals());

describe('offline Steadfast public-shape history normalization (not provider verification)', () => {
  it('blocks the canary at the mocked fetch boundary, not at a real provider', async () => {
    await expect(fetch('https://offline-canary.invalid')).rejects.toThrow('offline test network blocked');
    expect(blockedFetch).toHaveBeenCalledTimes(1);
  });
  it('preserves documented event identity/message without invented pickup, hub or rider', () => {
    expect(parse().events[0]).toMatchObject({ sourceEventId: '101', consignmentId: cid, message: 'Synthetic courier update', providerType: 2, stage: null, pickupVerified: false, location: null, riderName: null, riderPhone: null, riderNote: null });
  });
  it('does not convert naive provider times using the Bangladesh display timezone', () => {
    expect(parse().events[0]).toMatchObject({ providerEventAt: null, providerUpdatedAt: null, timestampUnresolved: true });
  });
  it('normalizes explicit Bangladesh offsets to the same UTC instant', () => {
    expect(parse({ created_at: '2026-11-22T12:00:00+06:00', updated_at: '2026-11-22T06:01:00Z' }).events[0]).toMatchObject({ providerEventAt: '2026-11-22T06:00:00.000Z', providerUpdatedAt: '2026-11-22T06:01:00.000Z', timestampUnresolved: false });
  });
  it('keeps impossible dates and invalid offsets unresolved', () => {
    expect(parse({ created_at: '2026-02-30T12:00:00Z', updated_at: '2026-11-22T06:00:00+15:00' }).events[0]).toMatchObject({ providerEventAt: null, providerUpdatedAt: null, timestampUnresolved: true });
  });
  it('never substitutes the local clock for missing timestamps', () => {
    expect(parse({ created_at: null, updated_at: null }).events[0]).toMatchObject({ providerEventAt: null, providerUpdatedAt: null, timestampUnresolved: false });
  });
  it('rejects malformed envelopes and missing expected parcel identity', () => {
    expect(normalizeSteadfastHistory({ tracking: {} }, cid).result).toBe('rejected');
    expect(normalizeSteadfastHistory(historyFixture, null).result).toBe('rejected');
  });
  it('accepts an empty history without creating an event', () => {
    expect(normalizeSteadfastHistory({ tracking: [] }, cid)).toEqual({ result: 'ok', events: [], issues: [], duplicates: 0 });
  });
  it('quarantines wrong-parcel events and does not leak their identity into issues', () => {
    expect(parse({ consignment_id: 'another-synthetic-parcel' })).toEqual({ result: 'partial', events: [], issues: [{ index: 0, reason: 'consignment_mismatch' }], duplicates: 0 });
  });
  it('does not display hidden courier events', () => {
    expect(parse({ hide_sender: 1 }).events).toEqual([]);
    expect(parse({ hide_sender: true }).issues[0]?.reason).toBe('hidden_event');
  });
  it('keeps unknown visibility blocked rather than inferring user-role meanings', () => {
    expect(parse({ hide_sender: undefined }).issues[0]?.reason).toBe('visibility_unknown');
  });
  it('keeps a deliveryman ID separate from identity and assignment proof', () => {
    expect(parse({ deliveryman_id: 88, text: 'Synthetic rider assigned at hub', rider_name: 'ignored', rider_phone: 'ignored' }).events[0]).toMatchObject({ deliverymanId: '88', riderName: null, riderPhone: null, riderNote: null, location: null, stage: null, pickupVerified: false });
  });
  it('does not turn numeric history status or unknown type into a shipment status', () => {
    expect(parse({ tracking_type: 999, status: 'delivered', confirm_status: 1 }).events[0]).toMatchObject({ providerType: 999, stage: null });
  });
  it('removes exact duplicate snapshots without changing the fixture', () => {
    const result = normalizeSteadfastHistory({ tracking: [row, { ...row }] }, cid);
    expect(result.events).toHaveLength(1); expect(result.duplicates).toBe(1);
    expect(historyFixture.tracking).toHaveLength(1);
  });
  it('quarantines conflicting duplicate IDs rather than silently selecting one revision', () => {
    const result = normalizeSteadfastHistory({ tracking: [row, { ...row, text: 'Changed synthetic update' }] }, cid);
    expect(result.events).toEqual([]); expect(result.issues.map(v => v.reason)).toEqual(['conflicting_duplicate', 'conflicting_duplicate']);
  });
  it('rejects oversized history instead of silently truncating it', () => {
    expect(normalizeSteadfastHistory({ tracking: Array.from({ length: HISTORY_EVENT_LIMIT + 1 }, () => row) }, cid).issues[0]?.reason).toBe('history_budget_exceeded');
  });
  it('quarantines oversized messages, invalid IDs and malformed individual events', () => {
    expect(parse({ text: 'x'.repeat(501) }).issues[0]?.reason).toBe('message_budget_exceeded');
    expect(parse({ id: {} }).issues[0]?.reason).toBe('invalid_event_id');
    expect(normalizeSteadfastHistory({ tracking: [null] }, cid).issues[0]?.reason).toBe('invalid_event');
  });
  it('the pure adapter performs no provider fetch beyond the blocked test canary', () => {
    parse(); expect(blockedFetch).toHaveBeenCalledTimes(1);
  });
});