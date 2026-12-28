import { describe, expect, it } from 'vitest';
import { courierByZone, zoneLabel, type ZoneOrder } from './courierZones';

const make = (courier: string, zone: string | null, delivered: number, returned: number): ZoneOrder[] => [
  ...Array.from({ length: delivered }, () => ({ courier, zone, status: 'delivered' })),
  ...Array.from({ length: returned }, () => ({ courier, zone, status: 'returned' })),
];

describe('courierByZone', () => {
  it('rates each courier per zone and marks the best one when there is something to compare', () => {
    const rows = courierByZone([...make('Steadfast', 'outside_dhaka', 9, 1), ...make('Pathao', 'outside_dhaka', 6, 4), ...make('Pathao', 'inside_dhaka', 8, 2)]);
    const get = (z: string, c: string) => rows.find((r) => r.zone === z && r.courier === c)!;
    expect(get('outside_dhaka', 'Steadfast')).toMatchObject({ rate: 90, best: true });
    expect(get('outside_dhaka', 'Pathao')).toMatchObject({ rate: 60, best: false });
    expect(get('inside_dhaka', 'Pathao').best).toBe(false); // alone in its zone
  });
  it('needs enough finished parcels and no tie before naming a best courier', () => {
    expect(courierByZone([...make('A', 'z', 3, 0), ...make('B', 'z', 5, 5)]).some((r) => r.best)).toBe(false);
    expect(courierByZone([...make('A', 'z', 5, 5), ...make('B', 'z', 5, 5)]).some((r) => r.best)).toBe(false);
  });
  it('counts parcels still on the way as sent only, and groups missing zones together', () => {
    const rows = courierByZone([{ courier: 'A', zone: null, status: 'shipped' }]);
    expect(rows[0]).toMatchObject({ zone: 'unknown', sent: 1, delivered: 0, returned: 0, rate: 0 });
    expect(zoneLabel('unknown')).toBe('No zone');
    expect(zoneLabel('inside_dhaka')).toBe('Inside Dhaka');
  });
});
