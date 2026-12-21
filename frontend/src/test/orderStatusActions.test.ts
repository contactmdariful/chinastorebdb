import { describe, expect, it, vi } from 'vitest';
import { applyStatusChange, createSubmitGuard, statusActions, transitionError, attention, type TransitionOrder } from '@/lib/orderTransitions';
import { workStages } from '@/lib/workStages';
import { countOrders, matchesActiveOrderFilters, type OrderSummaryRow } from '@/lib/orderSummary';

const o = (status: string, extra: Partial<TransitionOrder> = {}): TransitionOrder => ({ id: 'o1', status, booking_status: 'not_booked', ...extra });
const legacy = { lifecycle: false, courierOps: false, canEdit: true };
const life = { lifecycle: true, courierOps: true, canEdit: true };
const keys = (x: TransitionOrder, c = legacy) => statusActions(x, c).map((a) => a.key);

describe('status transitions', () => {
  it('pending can be confirmed or cancelled, never shipped/delivered', () => {
    expect(transitionError(o('pending'), 'confirmed')).toBeNull();
    expect(transitionError(o('pending'), 'shipped')).not.toBeNull();
    expect(transitionError(o('pending'), 'delivered')).not.toBeNull();
  });
  it('a booked parcel never becomes Shipped from staff', () => {
    expect(transitionError(o('confirmed', { booking_status: 'booked', consignment_id: 'C1' }), 'shipped', { lifecycle: true })).toMatch(/courier pickup/);
  });
  it('partial delivered stays distinct and closed statuses are not overwritten', () => {
    expect(transitionError(o('shipped'), 'partial_delivered')).toBeNull();
    expect(transitionError(o('partial_delivered'), 'cancelled')).not.toBeNull();
    for (const s of ['shipped', 'pending', 'confirmed', 'cancelled']) expect(transitionError(o('delivered'), s)).not.toBeNull();
    for (const s of ['pending', 'confirmed', 'shipped']) { expect(transitionError(o('cancelled'), s)).not.toBeNull(); expect(transitionError(o('returned'), s)).not.toBeNull(); }
  });
  it('unclear booking must be resolved before cancelling', () => {
    expect(transitionError(o('confirmed', { booking_status: 'uncertain' }), 'cancelled', { lifecycle: true })).toMatch(/Resolve/);
  });
});

describe('contextual actions', () => {
  it('shows only valid next actions per state', () => {
    expect(keys(o('pending'))).toEqual(['confirm', 'cancel']);
    expect(keys(o('pending'), life)).toEqual(['confirm', 'follow_up', 'cancel']);
    expect(keys(o('confirmed'), life)).toEqual(['prepare', 'book', 'cancel']);
    expect(keys(o('confirmed', { packing_status: 'packed' }), life)).toEqual(['book', 'cancel']);
    expect(keys(o('confirmed', { booking_status: 'uncertain' }), life)).toEqual(['resolve_booking']);
    expect(keys(o('confirmed', { booking_status: 'booked', consignment_id: 'C' }), life)).toEqual(['refresh', 'cancel']);
    expect(keys(o('shipped', { consignment_id: 'C' }))).toEqual(['refresh', 'mark_delivered', 'mark_partial', 'mark_returned']);
    expect(keys(o('partial_delivered', { consignment_id: 'C' }), life)).toEqual(['receive_return', 'record_return', 'refresh', 'mark_delivered', 'mark_returned']);
    expect(keys(o('returned'))).toEqual(['receive_return']);
    // Parcel back after a courier cancellation: one action that marks Returned and restocks.
    expect(keys(o('cancelled', { consignment_id: 'C' }))).toEqual(['receive_return']);
    expect(keys(o('cancelled'))).toEqual([]);
    expect(keys(o('partial_delivered', { consignment_id: 'C', return_status: 'inspected' }))).not.toContain('receive_return');
    expect(keys(o('returned', { return_status: 'inspected' }))).toEqual([]);
    expect(keys(o('cancelled'))).toEqual([]);
  });
  it('staff without edit permission get no actions', () => {
    expect(statusActions(o('pending'), { ...legacy, canEdit: false })).toEqual([]);
  });
  it('sensitive actions require confirmation', () => {
    const acts = statusActions(o('shipped', { consignment_id: 'C' }), legacy);
    for (const a of acts.filter((x) => x.to)) expect(a.confirm).toBeTruthy();
  });
  it('courier waits are labelled without claiming pickup', () => {
    expect(attention(o('confirmed', { booking_status: 'booked', consignment_id: 'C' }), true)).toEqual({ kind: 'courier', text: 'Awaiting courier pickup update' });
    expect(attention(o('pending'), true).kind).toBe('staff');
  });
});

describe('reliable updates', () => {
  it('server rejection is surfaced, never success', async () => {
    const w = { update: vi.fn(async () => ({ rows: 0, error: { message: 'Status change not allowed: pending to shipped' } })) };
    await expect(applyStatusChange(w, o('pending'), 'confirmed', { lifecycle: false })).rejects.toThrow('Not allowed: pending to shipped');
  });
  it('stale order (changed by courier/another user) fails instead of overwriting', async () => {
    const w = { update: vi.fn(async () => ({ rows: 0, error: null })) };
    await expect(applyStatusChange(w, o('shipped'), 'delivered', { lifecycle: false })).rejects.toThrow(/changed by someone else/);
    expect(w.update).toHaveBeenCalledWith('o1', 'shipped', 'delivered');
  });
  it('invalid transition never reaches the server', async () => {
    const w = { update: vi.fn() };
    await expect(applyStatusChange(w as never, o('delivered'), 'pending', { lifecycle: false })).rejects.toThrow();
    expect(w.update).not.toHaveBeenCalled();
  });
  it('duplicate submissions while in flight are ignored', async () => {
    const g = createSubmitGuard(); let release!: () => void;
    const fn = vi.fn(() => new Promise<void>((r) => { release = r; }));
    const first = g.run('o1', fn); const second = await g.run('o1', fn);
    expect(second).toBeUndefined(); expect(fn).toHaveBeenCalledTimes(1);
    release(); await first; expect(g.isBusy('o1')).toBe(false);
  });
});

describe('queue counts match queue results', () => {
  const rows: OrderSummaryRow[] = [
    ['pending', {}], ['pending', { call_status: 'waiting_for_call' }], ['confirmed', {}], ['confirmed', { packing_status: 'packed' }],
    ['confirmed', { booking_status: 'failed' }], ['confirmed', { booking_status: 'booked', consignment_id: 'C' }], ['shipped', {}],
    ['partial_delivered', {}], ['returned', {}], ['returned', { return_status: 'inspected' }], ['cancelled', {}], ['abandoned', {}],
  ].map(([status, extra], i) => ({ id: `${i}`, order_number: `Z${i}`, customer_name: i % 2 ? 'Rahim' : 'Karim', customer_phone: `0170000000${i}`, created_at: '2026-11-20T10:00:00Z', status: status as string, ...(extra as object) }));
  const base = { search: '', status: 'all', advancePayment: 'all', stage: 'all' };
  it('every queue count equals its filtered list, including with search applied', () => {
    for (const search of ['', 'Rahim']) {
      const f = { ...base, search };
      const c = countOrders(rows, f);
      for (const key of Object.keys(c.stages)) expect(c.stages[key]).toBe(rows.filter((r) => matchesActiveOrderFilters(r, { ...f, stage: key })).length);
    }
  });
  it('with the packing step, To pack and To book are disjoint', () => {
    const st = workStages(true); const pack = st.find((s) => s.key === 'to_pack')!; const book = st.find((s) => s.key === 'to_book')!;
    expect(rows.filter((r) => pack.match(r) && book.match(r))).toHaveLength(0);
    expect(rows.filter(pack.match).map((r) => r.id)).toEqual(['2']);
    expect(rows.filter(book.match).map((r) => r.id)).toEqual(['3']);
  });
});
