/** Groups cancelled orders by the reason staff recorded (for the Cancel reasons report). */
export interface CancelledOrder {
  cancel_reason?: string | null;
  cancel_note?: string | null;
  total?: number | string | null;
  src_channel?: string | null;
}

export interface CancelReasonRow { reason: string; orders: number; share: number; value: number; fromAds: number; notes: string[] }

export function cancelReasonRows(orders: readonly CancelledOrder[]): { rows: CancelReasonRow[]; total: number; lost: number } {
  const map = new Map<string, CancelReasonRow>();
  let lost = 0;
  for (const o of orders) {
    const key = o.cancel_reason || 'none';
    const row = map.get(key) ?? { reason: key, orders: 0, share: 0, value: 0, fromAds: 0, notes: [] };
    const value = Number(o.total) || 0;
    row.orders += 1;
    row.value += value;
    lost += value;
    if (o.src_channel?.endsWith('_ad')) row.fromAds += 1;
    const note = o.cancel_note?.trim();
    if (note && row.notes.length < 5) row.notes.push(note.slice(0, 120));
    map.set(key, row);
  }
  const total = orders.length;
  const rows = [...map.values()]
    .map((r) => ({ ...r, share: total ? Math.round((r.orders / total) * 100) : 0 }))
    .sort((a, b) => b.orders - a.orders || a.reason.localeCompare(b.reason));
  return { rows, total, lost };
}
