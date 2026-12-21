import { describe, expect, it } from 'vitest';
import { summarize } from '@/components/admin/StaffPerformance';

const r = (user_id: string, action: string, status?: string, name = 'Rina') => ({ user_id, action, entity_type: 'order', details: { user_name: name, ...(status ? { status } : {}) } });

describe('staff performance summary', () => {
  it('counts per staff and sorts by total', () => {
    const out = summarize([r('a', 'status_change', 'confirmed'), r('a', 'status_change', 'cancelled'), r('b', 'courier_booked', undefined, 'Sam'), r('b', 'status_change', 'shipped', 'Sam'), r('b', 'delete', undefined, 'Sam')]);
    expect(out.map((s) => [s.name, s.total])).toEqual([['Sam', 3], ['Rina', 2]]);
    expect(out[1]).toMatchObject({ confirmed: 1, cancelled: 1 });
  });
  it('ignores other entities and unknown actions', () => {
    expect(summarize([{ user_id: 'a', action: 'update', entity_type: 'product', details: null }, r('a', 'update')])).toEqual([]);
  });
});
