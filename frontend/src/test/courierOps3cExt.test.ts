import { describe, expect, it } from 'vitest';
import { classifyCourierStatus as liveClassify } from '../../supabase/functions/_shared/courierStatus';
import { classifyCourierStatus, runCourierPoll, type PollOrder } from '../../.lovable/staging/courier-ops-3c-ext/functions/_shared/courierStatus';
import { recordTracking, shipmentStageFor, trackingFromPoll, trackingFromWebhook } from '../../.lovable/staging/courier-ops-3c-ext/functions/_shared/courierTracking';
import { canConfirmReturn, codDiscrepancy, sortTimeline, stageLabel } from '@/lib/courierOps';
import { COURIER_OPS_ENABLED, courierOpsActive } from '@/lib/lifecycleFeature';

describe('Steadfast status mapping (extended)', () => {
  it('in_review is booking-pending: no order change, Waiting for Pickup', () => {
    expect(classifyCourierStatus('steadfast', 'in_review')).toMatchObject({ outcome: 'intermediate', target: null });
    expect(shipmentStageFor('steadfast', 'in_review')).toBe('waiting_for_pickup');
  });
  it('Steadfast pending does not prove pickup: kept as Courier Pending, never Shipped', () => {
    expect(classifyCourierStatus('steadfast', 'pending')).toMatchObject({ outcome: 'provisional', target: null });
    expect(shipmentStageFor('steadfast', 'pending')).toBe('courier_pending');
    expect(classifyCourierStatus('pathao', 'Pending').target).toBeNull();
    expect(classifyCourierStatus('pathao', 'Picked').target).toBe('shipped');
    expect(classifyCourierStatus('redx', 'Pickup').target).toBe('shipped');
  });
  it('generic Pending from other couriers keeps its old meaning', () => {
    expect(classifyCourierStatus('pathao', 'Pending').target).toBeNull();
    expect(classifyCourierStatus('redx', 'Pending').target).toBeNull();
    expect(shipmentStageFor('pathao', 'Pending')).toBe('waiting_for_pickup');
  });
  it('courier cancellation is not a customer cancellation: return expected, no order target', () => {
    expect(classifyCourierStatus('steadfast', 'cancelled')).toMatchObject({ outcome: 'cancelled', target: null });
    expect(shipmentStageFor('steadfast', 'cancelled')).toBe('return_expected');
  });
  it('approval-pending, partial and unknown never become Delivered', () => {
    expect(classifyCourierStatus('steadfast', 'delivered_approval_pending').target).toBeNull();
    expect(classifyCourierStatus('steadfast', 'partial_delivered').target).toBe('partial_delivered');
    expect(classifyCourierStatus('steadfast', 'brand_new').target).toBeNull();
    expect(shipmentStageFor('steadfast', 'brand_new')).toBe('unknown');
    expect(classifyCourierStatus('steadfast', 'delivered').target).toBe('delivered');
  });
  it('live Phase 3B rules are unchanged until promotion', () => {
    expect(liveClassify('steadfast', 'pending').target).toBeNull();
  });
});

describe('webhook tracking extraction', () => {
  it('reads documented Steadfast fields only; rider stays Not Available', () => {
    const u = trackingFromWebhook('steadfast', { notification_type: 'delivery_status', consignment_id: 123, status: 'pending', cod_amount: '1200', tracking_message: 'Received at hub', updated_at: '2026-11-21 10:00:00', rider_name: 'should be ignored' });
    expect(u).toMatchObject({ consignmentId: '123', rawStatus: 'pending', stage: 'courier_pending', codAmount: 1200, message: 'Received at hub', riderName: null, riderPhone: null, location: null });
    expect(u.providerEventAt).toBe('2026-11-21T04:00:00.000Z');
  });
  it('tracking_update without status records a message but never a stage', () => {
    const u = trackingFromWebhook('steadfast', { notification_type: 'tracking_update', consignment_id: 'C1', tracking_message: 'Out with rider' });
    expect(u.stage).toBeNull(); expect(u.rawStatus).toBeNull(); expect(u.message).toBe('Out with rider');
  });
  it('missing time is never replaced by the local clock; bad COD ignored', () => {
    const u = trackingFromWebhook('steadfast', { consignment_id: 'C1', status: 'hold', cod_amount: 'abc' });
    expect(u.providerEventAt).toBeNull(); expect(u.codAmount).toBeNull();
  });
  it('polling carries status only', () => {
    expect(trackingFromPoll('steadfast', 'C1', 'delivered')).toMatchObject({ stage: 'delivered', codAmount: null, message: null });
  });
  it('a tracking database failure is isolated and reported as failed', async () => {
    expect(await recordTracking(async () => { throw new Error('db'); }, 'steadfast', 'o', 'webhook', trackingFromPoll('steadfast', 'C1', 'pending'))).toBe('failed');
    expect(await recordTracking(async () => ({ data: { result: 'recorded' }, error: null }), 'steadfast', 'o', 'webhook', trackingFromPoll('steadfast', 'C1', 'pending'))).toBe('recorded');
    expect(await recordTracking(async () => ({ data: null, error: null }), 'steadfast', 'o', 'webhook', { ...trackingFromPoll('steadfast', 'C1', 'x'), consignmentId: null })).toBe('skipped');
  });
});

describe('polling with extended rules', () => {
  it('a confirmed booked order reporting bare Steadfast pending has no Shipped target or notification', async () => {
    const o: PollOrder = { id: 'o1', order_number: '1', status: 'confirmed', courier_id: 'c', consignment_id: 'C1', tracking_code: null, status_version: 'v', lease_token: 'l' };
    let claimed = false; const applied: unknown[] = []; const notes: string[] = [];
    const s = await runCourierPoll({
      claim: async () => (claimed ? [] : (claimed = true, [o])),
      courierFor: () => ({ code: 'steadfast', active: true }),
      lookup: async () => ({ kind: 'ok', raw: 'pending' }),
      apply: async (i) => { applied.push(i); return { result: 'ignored', reason: 'pickup_not_verified' }; },
      release: async () => {}, notify: async (_id, st) => { notes.push(st); }, sleep: async () => {},
    });
    expect(applied).toHaveLength(1);
    expect(applied[0]).toMatchObject({ raw_status: 'pending', target: null, outcome: 'provisional' });
    expect(notes).toEqual([]); expect(s.updated).toBe(0);
  });
  it('in_review never notifies', async () => {
    const o: PollOrder = { id: 'o1', order_number: '1', status: 'confirmed', courier_id: 'c', consignment_id: 'C1', tracking_code: null, status_version: 'v', lease_token: 'l' };
    let claimed = false; const notes: string[] = [];
    await runCourierPoll({
      claim: async () => (claimed ? [] : (claimed = true, [o])), courierFor: () => ({ code: 'steadfast', active: true }),
      lookup: async () => ({ kind: 'ok', raw: 'in_review' }), apply: async () => ({ result: 'ignored', reason: 'not_final_intermediate' }),
      release: async () => {}, notify: async (_id, st) => { notes.push(st); }, sleep: async () => {},
    });
    expect(notes).toEqual([]);
  });
});

describe('admin helpers', () => {
  it('feature stays off', () => { expect(COURIER_OPS_ENABLED).toBe(false); expect(courierOpsActive()).toBe(false); });
  it('COD discrepancy compares courier total with order total without changing it', () => {
    expect(codDiscrepancy(1500, [{ current_cod_amount: 1500 }])).toBeNull();
    expect(codDiscrepancy(1500, [{ current_cod_amount: 1200 }])).toBe(-300);
    expect(codDiscrepancy(2000, [{ current_cod_amount: 1200 }, { current_cod_amount: 800 }])).toBeNull();
    expect(codDiscrepancy(1500, [{ current_cod_amount: null }])).toBeNull();
  });
  it('return can be confirmed only when the parcel is expected back', () => {
    expect(canConfirmReturn({ return_state: 'expected' })).toBe(true);
    expect(canConfirmReturn({ return_state: 'awaiting_confirmation' })).toBe(true);
    expect(canConfirmReturn({ return_state: 'none' })).toBe(false);
    expect(canConfirmReturn({ return_state: 'received' })).toBe(false);
  });
  it('labels never invent values', () => {
    expect(stageLabel('at_warehouse')).toBe('Return Awaiting Confirmation');
    expect(stageLabel(null)).toBe('Not available');
  });
  it('timeline orders by courier time, falling back to receipt time', () => {
    const t = sortTimeline([
      { provider_event_at: '2026-11-21T10:00:00Z', received_at: '2026-11-21T12:00:00Z', id: 'a' },
      { provider_event_at: null, received_at: '2026-11-21T11:00:00Z', id: 'b' },
    ]);
    expect(t.map((x) => x.id)).toEqual(['b', 'a']);
  });
});
