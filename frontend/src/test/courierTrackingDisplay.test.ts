import { describe, it, expect } from 'vitest';
import { courierStatusKind, courierDisplayHistory, courierEventTime } from '@/lib/courierTrackingDisplay';

describe('courier tracking presentation without inferred evidence', () => {
  it('out-for-delivery remains distinct from delivered', () => expect(courierStatusKind('Out for Delivery')).toBe('out_for_delivery'));
  it('delivery approval is not delivered', () => expect(courierStatusKind('delivered_approval_pending')).toBe('delivered_approval_pending'));
  it('partial delivery is not complete delivery', () => expect(courierStatusKind('partial_delivered')).toBe('partial_delivered'));
  it('pending is not transit or pickup', () => expect(courierStatusKind('pending')).toBe('pending'));
  it('free text is not a status', () => expect(courierStatusKind('delivery_problem_at_hub')).toBe('unknown'));
  it('status-only responses do not manufacture events', () => expect(courierDisplayHistory({ delivery_status: 'delivered' }, 'steadfast', '123')).toEqual([]));
  it('history text is generic courier text and cannot identify a rider or pickup', () => {
    expect(courierDisplayHistory({ tracking: [{ consignment_id: 123, text: 'Synthetic handover note', tracking_type: 2, deliveryman_id: 44, created_at: '2026-11-22 10:00:00' }] }, 'steadfast', '123'))
      .toEqual([{ status: 'Courier update', note: 'Synthetic handover note', timestamp: null }]);
  });
  it('another consignment and missing binding cannot contaminate history', () => {
    expect(courierDisplayHistory({ tracking: [{ consignment_id: 124, text: 'Other' }, { text: 'Missing' }, null] }, 'steadfast', '123')).toEqual([]);
  });
  it('preserves explicit provider time and orders newest first', () => {
    const result = courierDisplayHistory({ tracking: [
      { consignment_id: 123, text: 'Old', created_at: '2026-11-22T10:00:00+06:00' },
      { consignment_id: 123, text: 'New', created_at: '2026-11-22T11:00:00+06:00' },
    ] }, 'steadfast', '123');
    expect(result.map(e => e.note)).toEqual(['New', 'Old']);
    expect(result[0].timestamp).toBe('2026-11-22T05:00:00.000Z');
  });
  it('invalid calendar times never become a fabricated event time', () => {
    expect(courierEventTime('2026-02-30T10:00:00Z')).toBeNull();
    expect(courierEventTime(undefined)).toBeNull();
  });
});