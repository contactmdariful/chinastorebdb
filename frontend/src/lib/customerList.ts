import { phoneKey } from '@/lib/customerLookup';

/** The Customers list: real order numbers per phone (from orders, not the stale customer columns), views and sorting. */
export interface CustomerStats { orders: number; delivered: number; failed: number; spent: number; last_order_at: string | null }
export interface CustomerRow { id: string; name: string; phone: string; email?: string | null; risk_score: number; is_blocked: boolean; created_at: string }

const EMPTY: CustomerStats = { orders: 0, delivered: 0, failed: 0, spent: 0, last_order_at: null };
export const statsFor = (c: Pick<CustomerRow, 'phone'>, stats?: Record<string, CustomerStats>) => stats?.[phoneKey(c.phone) ?? ''] ?? EMPTY;

export const CUSTOMER_VIEWS: { value: string; label: string; tone?: 'danger' | 'warning' }[] = [
  { value: 'all', label: 'All' },
  { value: 'returning', label: 'Returning' },
  { value: 'new', label: 'New' },
  { value: 'blocked', label: 'Blocked', tone: 'danger' },
  { value: 'risky', label: 'High risk', tone: 'warning' },
];

export function matchesCustomerView(c: CustomerRow, s: CustomerStats, view: string): boolean {
  switch (view) {
    case 'returning': return s.orders >= 2;
    case 'new': return s.orders <= 1;
    case 'blocked': return c.is_blocked;
    case 'risky': return (c.risk_score ?? 0) >= 70 || (s.orders >= 2 && s.failed > s.delivered);
    default: return true;
  }
}

/** Joined within the last N days ('' = any time). */
export function joinedWithin(c: Pick<CustomerRow, 'created_at'>, days: string, now = Date.now()): boolean {
  const n = Number(days);
  if (!n) return true;
  const t = Date.parse(/[zZ]|[+-]\d\d:?\d\d$/.test(c.created_at) ? c.created_at : c.created_at.replace(' ', 'T') + 'Z');
  return Number.isFinite(t) && now - t <= n * 86_400_000;
}

export function sortCustomers<T extends CustomerRow>(rows: T[], sort: string, stats?: Record<string, CustomerStats>): T[] {
  const s = (c: T) => statsFor(c, stats);
  const by: Record<string, (a: T, b: T) => number> = {
    newest: (a, b) => b.created_at.localeCompare(a.created_at),
    orders: (a, b) => s(b).orders - s(a).orders,
    spent: (a, b) => s(b).spent - s(a).spent,
    last_order: (a, b) => String(s(b).last_order_at ?? '').localeCompare(String(s(a).last_order_at ?? '')),
    name: (a, b) => (a.name || '').localeCompare(b.name || ''),
  };
  return [...rows].sort(by[sort] ?? by.newest);
}
