/** Courier results per delivery zone: which courier delivers best where. Advice only; nothing is booked automatically. */
export interface ZoneOrder { courier: string; zone: string | null; status: string }
export interface ZoneCourierRow { zone: string; courier: string; sent: number; delivered: number; returned: number; rate: number; best: boolean }

/** A courier needs at least this many finished parcels (delivered or returned) in a zone before it can be called best. */
export const MIN_FINISHED = 5;

export const zoneLabel = (z: string) => (z === 'inside_dhaka' ? 'Inside Dhaka' : z === 'outside_dhaka' ? 'Outside Dhaka' : z === 'unknown' ? 'No zone' : z.replace(/_/g, ' '));

export function courierByZone(orders: ZoneOrder[]): ZoneCourierRow[] {
  const map = new Map<string, Omit<ZoneCourierRow, 'rate' | 'best'>>();
  for (const o of orders) {
    const zone = o.zone || 'unknown';
    const key = `${zone}\u0000${o.courier}`;
    const r = map.get(key) ?? { zone, courier: o.courier, sent: 0, delivered: 0, returned: 0 };
    r.sent++;
    if (o.status === 'delivered') r.delivered++;
    else if (o.status === 'returned') r.returned++;
    map.set(key, r);
  }
  const rows = [...map.values()].map((r) => {
    const finished = r.delivered + r.returned;
    return { ...r, rate: finished ? Math.round((r.delivered / finished) * 100) : 0, best: false };
  });
  const finished = (r: ZoneCourierRow) => r.delivered + r.returned;
  for (const zone of new Set(rows.map((r) => r.zone))) {
    const pool = rows.filter((r) => r.zone === zone && finished(r) >= MIN_FINISHED);
    if (pool.length < 2) continue; // nothing to compare
    const top = pool.reduce((a, b) => (b.rate > a.rate || (b.rate === a.rate && finished(b) > finished(a)) ? b : a));
    // A tie at the top is not a recommendation.
    if (pool.filter((r) => r.rate === top.rate).length === 1) top.best = true;
  }
  return rows.sort((a, b) => a.zone.localeCompare(b.zone) || b.rate - a.rate || b.sent - a.sent);
}
