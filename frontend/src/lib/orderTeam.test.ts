import { describe, it, expect } from 'vitest';
import { slaState, overdueCount, matchesAssignee, noteIsEnough, waitingLabel, ORDER_TEAM_DEFAULTS as S } from './orderTeam';
import { matchesActiveOrderFilters, type OrderSummaryRow } from './orderSummary';

const now = Date.parse('2026-12-27T10:00:00Z');
const ago = (min: number) => new Date(now - min * 60_000).toISOString();
const o = (min: number, extra = {}) => ({ status: 'pending', created_at: ago(min), first_contact_at: null, ...extra });

describe('new order call timer', () => {
  it('is ok under 15 minutes, due from 15, alert from 30', () => {
    expect(slaState(o(5), S, now)).toEqual({ state: 'ok', minutes: 5 });
    expect(slaState(o(15), S, now)?.state).toBe('due');
    expect(slaState(o(29), S, now)?.state).toBe('due');
    expect(slaState(o(30), S, now)?.state).toBe('alert');
  });
  it('only times untouched Pending orders from the last day', () => {
    expect(slaState(o(40, { first_contact_at: ago(10) }), S, now)).toBeNull();
    expect(slaState(o(40, { status: 'confirmed' }), S, now)).toBeNull();
    expect(slaState(o(40, { is_deleted: true }), S, now)).toBeNull();
    expect(slaState(o(60 * 25), S, now)).toBeNull(); // old orders are not timed
    expect(slaState(o(-5), S, now)).toBeNull(); // clock skew
  });
  it('counts due and alert orders', () => {
    expect(overdueCount([o(5), o(20), o(45), o(50, { first_contact_at: ago(1) })], S, now)).toEqual({ due: 2, alert: 1 });
  });
  it('labels the wait', () => {
    expect(waitingLabel(12)).toBe('12m');
    expect(waitingLabel(65)).toBe('1h 5m');
    expect(waitingLabel(120)).toBe('2h');
  });
});

describe('notes and assignment helpers', () => {
  it('a note must have real characters', () => {
    expect(noteIsEnough('ok', 5)).toBe(false);
    expect(noteIsEnough('.... ....', 5)).toBe(false);
    expect(noteIsEnough('Did not pick up', 5)).toBe(true);
  });
  it('filters by assignee', () => {
    expect(matchesAssignee({ assigned_to: 'a' }, 'me', 'a')).toBe(true);
    expect(matchesAssignee({ assigned_to: 'a' }, 'me', 'b')).toBe(false);
    expect(matchesAssignee({ assigned_to: null }, 'none', 'b')).toBe(true);
    expect(matchesAssignee({ assigned_to: 'c' }, 'c', 'b')).toBe(true);
    expect(matchesAssignee({ assigned_to: 'c' }, 'all', 'b')).toBe(true);
  });
  it('the orders list filter uses it', () => {
    const base = { id: '1', order_number: 'ZB1', customer_name: 'R', customer_phone: '017', status: 'pending', created_at: ago(1) } as OrderSummaryRow;
    const f = { search: '', status: 'all', advancePayment: 'all', stage: 'all' };
    expect(matchesActiveOrderFilters({ ...base, assigned_to: 'a' }, { ...f, assignee: 'a' })).toBe(true);
    expect(matchesActiveOrderFilters({ ...base, assigned_to: 'a' }, { ...f, assignee: 'none' })).toBe(false);
    expect(matchesActiveOrderFilters(base, { ...f, assignee: 'none' })).toBe(true);
    expect(matchesActiveOrderFilters(base, { ...f, assignee: 'me', me: 'a' })).toBe(false);
  });
});
