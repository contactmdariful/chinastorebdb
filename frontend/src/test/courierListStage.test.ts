import { describe, expect, it } from 'vitest';
import { courierListDisplay, type ShipmentEvidence, type SavedObservation } from '@/lib/courierListStage';
import { countOrders, matchesActiveOrderFilters, type OrderSummaryRow } from '@/lib/orderSummary';
import { statusActions } from '@/lib/orderTransitions';

const booked = '2026-11-26T06:00:00Z';
const event = (raw_status: string, extra: Partial<SavedObservation> = {}): SavedObservation => ({
  provider: 'steadfast', raw_status, created_at: '2026-11-26T07:00:00Z', result: 'ignored', ...extra,
});
const evidence = (extra: Partial<ShipmentEvidence> = {}): ShipmentEvidence => ({
  consignment_id: 'synthetic-C1', provider: 'steadfast', binding: { new_value: 'synthetic-C1', created_at: booked },
  latest: null, progress: null, message: null, ...extra,
});
describe('read-only post-booking courier stages', () => {
  it('a booked parcel with nothing heard yet is Waiting for Pickup', () => {
    expect(courierListDisplay(evidence()).stage).toBe('awaiting_pickup');
  });
  it.each([
    ['order.created', 'awaiting_pickup'], ['order.pickup-requested', 'awaiting_pickup'], ['Pickup_Requested', 'awaiting_pickup'],
    ['order.picked', 'in_transit'], ['order.at-the-sorting-hub', 'in_transit'], ['order.received-at-last-mile-hub', 'in_transit'],
    ['order.assigned-for-delivery', 'in_transit'], ['order.return-in-transit', 'returning'], ['something-new', 'unknown'],
  ])('Pathao %s is %s', (raw, stage) => {
    expect(courierListDisplay(evidence({ provider: 'pathao', latest: event(raw, { provider: 'pathao' }) })).stage).toBe(stage);
  });
  it('Steadfast in_review is Waiting for Pickup', () => {
    expect(courierListDisplay(evidence({ latest: event('in_review') })).stage).toBe('awaiting_pickup');
  });
  it('Steadfast pending is In Transit after pickup and hub entry', () => {
    expect(courierListDisplay(evidence({ latest: event('pending') })).stage).toBe('in_transit');
  });
  it.each(['pathao', 'redx'])('%s pending must not inherit the Steadfast transit meaning', provider => {
    expect(courierListDisplay(evidence({ provider, latest: event('pending', { provider }) })).stage).toBe('awaiting_pickup');
  });
  it('a later review cannot erase current-consignment Steadfast pending progress', () => {
    expect(courierListDisplay(evidence({ latest: event('in_review'), progress: event('pending') })).stage).toBe('in_transit');
  });
  it('old Steadfast pending cannot prove transit on a new booking', () => {
    expect(courierListDisplay(evidence({ latest: event('pending', { created_at: '2026-11-25T07:00:00Z' }) })).stage).toBe('awaiting_pickup');
  });
  it.each(['Picked', 'Pickup', 'in_transit', 'Out for Delivery', 'hold'])('%s confirms transit from a saved current observation', raw => {
    expect(courierListDisplay(evidence({ latest: event(raw) })).stage).toBe('in_transit');
  });
  it('later pending cannot erase confirmed current transit', () => {
    expect(courierListDisplay(evidence({ latest: event('pending'), progress: event('in_transit') })).stage).toBe('in_transit');
  });
  it.each(['delivered_approval_pending', 'partial_delivered_approval_pending'])('%s awaits approval rather than completing an order', raw => {
    expect(courierListDisplay(evidence({ latest: event(raw) })).stage).toBe('delivery_pending');
  });
  it.each(['Return In Transit', 'cancelled_approval_pending'])('%s is returning, not warehouse receipt', raw => {
    expect(courierListDisplay(evidence({ latest: event(raw) })).stage).toBe('returning');
  });
  it('absent current binding remains unknown', () => {
    expect(courierListDisplay(evidence({ binding: null, latest: event('in_transit') })).stage).toBe('unknown');
  });
  it('old-assignment and equal-time observations cannot prove pickup', () => {
    for (const created_at of ['2026-11-25T07:00:00Z', booked]) {
      expect(courierListDisplay(evidence({ latest: event('in_transit', { created_at }) })).stage).toBe('awaiting_pickup');
    }
  });
  it('another provider or rejected/stale observation cannot prove pickup', () => {
    for (const extra of [{ provider: 'redx' }, { result: 'stale' }, { result: 'failed' }]) {
      expect(courierListDisplay(evidence({ latest: event('in_transit', extra) })).stage).toBe('awaiting_pickup');
    }
  });
  it('notes display only for the current consignment and never promote a stage or rider identity', () => {
    const message = { consignment_id: 'synthetic-C1', provider: 'steadfast', message: 'Synthetic courier note: pickup', received_at: '2026-11-26T07:00:00Z' };
    const display = courierListDisplay(evidence({ message }));
    expect(display.note).toBe(message.message);
    expect(display.stage).toBe('awaiting_pickup');
    expect(courierListDisplay(evidence({ message: { ...message, consignment_id: 'old-C0' } })).note).toBeNull();
  });
  it('booking and saved update times retain their actual sources', () => {
    const display = courierListDisplay(evidence({ latest: event('pending') }));
    expect(display.bookedAt).toBe(booked);
    expect(display.updatedAt).toBe('2026-11-26T07:00:00Z');
  });
  it('stage projection does not mutate evidence or stored status/actions', () => {
    const input = evidence({ latest: event('pending') });
    const before = JSON.stringify(input);
    courierListDisplay(input);
    expect(JSON.stringify(input)).toBe(before);
    const order = { id: 'synthetic-order', status: 'shipped', consignment_id: 'synthetic-C1' };
    expect(statusActions(order, { lifecycle: false, courierOps: false, canEdit: true }).map(a => a.key))
      .toEqual(['refresh', 'mark_delivered', 'mark_partial', 'mark_returned']);
    expect(order.status).toBe('shipped');
  });
});
describe('list filters and counts', () => {
  const rows: OrderSummaryRow[] = ['awaiting_pickup', 'in_transit', 'delivery_pending', 'returning', 'unknown'].map((stage, i) => ({
    id: `synthetic-${i}`, order_number: `QA${i}`, customer_name: 'Synthetic', customer_phone: '', created_at: booked,
    status: 'shipped', courier_stage: stage as ReturnType<typeof courierListDisplay>['stage'],
  }));
  const base = { search: '', status: 'all', advancePayment: 'all', stage: 'all' };
  it('Steadfast review and pending land in their matching pickup/transit queues', () => {
    const orders = ['in_review', 'pending'].map((raw, i) => ({ ...rows[i], courier_stage: courierListDisplay(evidence({ latest: event(raw) })).stage }));
    expect(countOrders(orders, base).stages.awaiting_pickup).toBe(1);
    expect(countOrders(orders, base).stages.in_transit).toBe(1);
    expect(countOrders(orders, base).stages.courier_unknown).toBe(0);
    expect(orders.filter(o => matchesActiveOrderFilters(o, { ...base, stage: 'in_transit' })).map(o => o.id)).toEqual(['synthetic-1']);
  });
  it.each(['awaiting_pickup', 'in_transit', 'delivery_pending', 'returning', 'courier_unknown'])('%s opens exactly its counted orders', stage => {
    expect(countOrders(rows, base).stages[stage]).toBe(1);
    expect(rows.filter(o => matchesActiveOrderFilters(o, { ...base, stage }))).toHaveLength(1);
  });
  it('delivered and partial remain distinct stored results', () => {
    const final = [{ ...rows[0], status: 'delivered' }, { ...rows[1], status: 'partial_delivered' }];
    expect(countOrders(final, base).stages.delivered).toBe(1);
    expect(countOrders(final, base).stages.partial).toBe(1);
    expect(countOrders(final, base).stages.awaiting_pickup).toBe(0);
  });
});