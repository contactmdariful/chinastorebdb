/** Which incomplete orders are worth a call first: bigger carts, a filled-in address, a good courier record and past buyers go up; poor records and old carts go down. */
export type PriorityLevel = 'high' | 'normal' | 'low';

export interface PriorityInput {
  total: number | string | null;
  customer_name?: string | null;
  customer_address?: string | null;
  risk_score?: number | null;
  created_at: string;
}

export interface PriorityHistory { delivered: number; failed: number }

export function incompletePriority(o: PriorityInput, history: PriorityHistory | undefined, now = Date.now()): { score: number; level: PriorityLevel; reasons: string[] } {
  let score = 50;
  const reasons: string[] = [];
  const total = Number(o.total) || 0;
  const value = Math.min(25, Math.floor(total / 200));
  if (value > 0) { score += value; if (value >= 10) reasons.push('Big cart'); }
  if ((o.customer_address ?? '').trim()) { score += 10; reasons.push('Address filled'); }
  if ((o.customer_name ?? '').trim()) score += 5;
  const risk = typeof o.risk_score === 'number' ? o.risk_score : 50;
  if (risk <= 30) { score += 15; reasons.push('Good courier record'); }
  else if (risk >= 70) { score -= 30; reasons.push('Poor courier record'); }
  if (history && history.delivered > 0) { score += 15; reasons.push('Bought before'); }
  if (history && history.failed >= 2) { score -= 15; reasons.push('Cancelled or returned before'); }
  const hours = (now - new Date(o.created_at).getTime()) / 3_600_000;
  if (hours <= 2) score += 5;
  else if (hours > 24) { score -= 10; reasons.push('Over a day old'); }
  score = Math.max(0, Math.min(100, score));
  return { score, level: score >= 70 ? 'high' : score < 40 ? 'low' : 'normal', reasons };
}

/** Delivered / cancelled-or-returned order counts per phone, from the orders already loaded. */
export function historyByPhone(orders: readonly { customer_phone: string; status: string; is_deleted?: boolean }[]): Map<string, PriorityHistory> {
  const map = new Map<string, PriorityHistory>();
  for (const o of orders) {
    if (o.is_deleted) continue;
    const h = map.get(o.customer_phone) ?? { delivered: 0, failed: 0 };
    if (o.status === 'delivered') h.delivered += 1;
    else if (o.status === 'cancelled' || o.status === 'returned') h.failed += 1;
    else continue;
    map.set(o.customer_phone, h);
  }
  return map;
}

export function sortByPriority<T extends PriorityInput & { customer_phone: string }>(rows: readonly T[], history: Map<string, PriorityHistory>, now = Date.now()): T[] {
  return rows
    .map((r) => ({ r, s: incompletePriority(r, history.get(r.customer_phone), now).score }))
    .sort((a, b) => b.s - a.s || new Date(b.r.created_at).getTime() - new Date(a.r.created_at).getTime())
    .map((x) => x.r);
}
