import { describe, expect, it } from 'vitest';
import { riderHistoryForParcel, type RiderHistoryEvent } from '@/lib/riderAssignmentHistory';

const event = (id: string, overrides: Partial<RiderHistoryEvent> = {}): RiderHistoryEvent => ({
  id, parcel_id: 'synthetic-parcel', rider_name: 'Rider A', rider_phone: '01711111111', rider_note: 'call first',
  rider_assigned_at: '2026-11-21T10:00:00Z', rider_assignment_changed: true, rider_update_applied: true,
  provider_event_at: '2026-11-21T10:00:00Z', received_at: '2026-11-21T10:01:00Z', source: 'manual', ...overrides,
});

describe('staged assignment history projection', () => {
  it('keeps old and new assignment notes independent after reassignment', () => {
    const a = event('a');
    const b = event('b', { rider_name: 'Rider B', rider_phone: '01722222222', rider_note: null, provider_event_at: '2026-11-21T11:00:00Z' });
    const input = [a,b];
    const rows = riderHistoryForParcel(input,'synthetic-parcel');
    expect(rows.map((row) => [row.rider_name,row.rider_note])).toEqual([['Rider B',null],['Rider A','call first']]);
    expect(input.map((row) => row.id)).toEqual(['a','b']);
  });
  it('excludes other parcels and non-rider events', () => {
    const rows = riderHistoryForParcel([event('a'),event('other',{parcel_id:'another-parcel'}),event('status',{rider_name:null,rider_phone:null,rider_note:null,rider_assignment_changed:false})],'synthetic-parcel');
    expect(rows.map((row) => row.id)).toEqual(['a']);
  });
  it('retains stale observations as unapplied without turning them into assignments', () => {
    const rows = riderHistoryForParcel([event('stale',{rider_update_applied:false,rider_assignment_changed:false})],'synthetic-parcel');
    expect(rows[0]).toMatchObject({rider_update_applied:false,rider_assignment_changed:false,rider_name:'Rider A'});
  });
  it('uses receipt time only for ordering when provider time is missing', () => {
    const rows = riderHistoryForParcel([event('a'),event('unknown',{provider_event_at:null,rider_assigned_at:null,received_at:'2026-11-21T12:00:00Z'})],'synthetic-parcel');
    expect(rows.map((row) => row.id)).toEqual(['unknown','a']);
    expect(rows[0].rider_assigned_at).toBeNull();
  });
});