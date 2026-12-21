import { describe, expect, it } from 'vitest';
import { assignedRiderView } from '@/lib/assignedRider';

describe('current staged assignment display', () => {
  it('reads identity and note from the current saved parcel snapshot', () => {
    expect(assignedRiderView({ rider_name: ' Synthetic B ', rider_phone: ' SYNTHETIC-PHONE ', rider_note: ' Call at entrance ', rider_assigned_at: '2026-11-22T08:00:00Z' }))
      .toEqual({ name: 'Synthetic B', phone: 'SYNTHETIC-PHONE', note: 'Call at entrance', assignedAt: '2026-11-22T08:00:00.000Z' });
  });
  it('reassignment without a new note cannot borrow the prior note', () => {
    const old = assignedRiderView({ rider_name: 'Synthetic A', rider_note: 'Old note' });
    const current = assignedRiderView({ rider_name: 'Synthetic B', rider_note: null });
    expect(old.note).toBe('Old note');
    expect(current).toMatchObject({ name: 'Synthetic B', note: null });
  });
  it('empty and omitted fields remain explicitly unavailable, never invented', () => {
    expect(assignedRiderView({ rider_name: '  ', rider_phone: '', rider_note: '\n' })).toEqual({ name: null, phone: null, note: null, assignedAt: null });
  });
  it('a note alone never identifies a rider or assignment time', () => {
    expect(assignedRiderView({ rider_note: 'Synthetic problem' })).toEqual({ name: null, phone: null, note: 'Synthetic problem', assignedAt: null });
  });
  it('unverified or invalid assignment time stays unknown', () => {
    expect(assignedRiderView({ rider_assigned_at: '2026-11-22 10:00:00' }).assignedAt).toBeNull();
    expect(assignedRiderView({ rider_assigned_at: '2026-02-30T10:00:00Z' }).assignedAt).toBeNull();
  });
});