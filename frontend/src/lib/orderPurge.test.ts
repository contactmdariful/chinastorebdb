import { describe, expect, it } from 'vitest';
import { canPurgeOrders, purgeBlock } from './orderPurge';

const trash = { is_deleted: true, consignment_id: null, booking_status: 'not_booked', advance_payment_status: 'not_required', stock_out_at: null };

describe('Trash → delete for good', () => {
  it('only Super Admin, Admin and Manager', () => {
    expect(canPurgeOrders(['super_admin'])).toBe(true);
    expect(canPurgeOrders(['manager'])).toBe(true);
    expect(canPurgeOrders(['staff', 'support'])).toBe(false);
  });
  it('orders the courier never picked up can go', () => {
    for (const status of ['pending', 'confirmed', 'abandoned', 'cancelled']) expect(purgeBlock({ ...trash, status })).toBeNull();
  });
  it('keeps anything that went out, a booked parcel not yet cancelled, and paid advances', () => {
    expect(purgeBlock({ ...trash, status: 'pending', is_deleted: false })).toBe('not_in_trash');
    expect(purgeBlock({ ...trash, status: 'returned' })).toBe('went_out');
    expect(purgeBlock({ ...trash, status: 'cancelled', stock_out_at: '2026-12-01T00:00:00Z' })).toBe('went_out');
    expect(purgeBlock({ ...trash, status: 'confirmed', consignment_id: 'SF1', booking_status: 'booked' })).toBe('cancel_first');
    expect(purgeBlock({ ...trash, status: 'cancelled', consignment_id: 'SF1', booking_status: 'booked' })).toBeNull();
    expect(purgeBlock({ ...trash, status: 'confirmed', booking_status: 'uncertain' })).toBe('booking_unresolved');
    expect(purgeBlock({ ...trash, status: 'pending', advance_payment_status: 'paid' })).toBe('has_payment');
  });
});
