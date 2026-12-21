import { useQuery } from '@tanstack/react-query';
import { supabase } from '@/integrations/supabase/client';
import { eachDayOfInterval, endOfDay, format, startOfDay, subDays } from '@/lib/bdDate';
import { isSaleStatus } from '@/lib/salesLogic';
import { adminSecondaryGate } from '@/lib/requestGate';

export type DashboardRange = '1d' | '7d' | '30d' | '90d';

const RANGE_DAYS: Record<DashboardRange, number> = { '1d': 1, '7d': 7, '30d': 30, '90d': 90 };
const PAGE = 1000;

/** Current period (ends today, Dhaka time) and the same-length period before it. */
export function dashboardPeriods(range: DashboardRange) {
  const days = RANGE_DAYS[range];
  const end = endOfDay(new Date());
  const start = startOfDay(subDays(new Date(), days - 1));
  const prevEnd = endOfDay(subDays(new Date(), days));
  const prevStart = startOfDay(subDays(new Date(), days * 2 - 1));
  return { days, start, end, prevStart, prevEnd };
}

/** Reads every row in pages of 1000, so a busy period is never cut short. */
async function fetchAll<T>(build: (from: number, to: number) => PromiseLike<{ data: T[] | null; error: unknown }>): Promise<T[]> {
  const rows: T[] = [];
  for (let from = 0; ; from += PAGE) {
    const { data, error } = await build(from, from + PAGE - 1);
    if (error) throw error;
    rows.push(...(data || []));
    if (!data || data.length < PAGE) return rows;
  }
}

interface OrderRow {
  id: string;
  status: string;
  total: number | string;
  created_at: string;
  confirmed_at: string | null;
  fb_click_id: string | null;
  fbc: string | null;
  fb_source: string | null;
  meta_landing_url: string | null;
}

export interface Kpi {
  value: number;
  previous: number;
  /** Percent change vs the previous period; null when there is nothing to compare with. */
  change: number | null;
  series: number[];
}

export interface DashboardAnalytics {
  revenue: Kpi;
  orders: Kpi;
  customers: Kpi;
  aov: Kpi;
  /** Delivered ÷ (delivered + partial + returned) for orders placed in the period that the courier finished. */
  deliverySuccess: Kpi;
  daily: { date: string; revenue: number; orders: number }[];
  statusSplit: { status: string; value: number }[];
  funnel: { key: string; label: string; value: number }[];
  sources: { label: string; value: number }[];
  /** Placed (not incomplete) order ids in the current period, for best sellers. */
  placedOrderIds: string[];
}

const pct = (curr: number, prev: number): number | null => (prev === 0 ? (curr === 0 ? 0 : null) : Math.round(((curr - prev) / prev) * 1000) / 10);
const dayKey = (iso: string | Date) => format(new Date(iso), 'yyyy-MM-dd');
const hourKey = (iso: string | Date) => format(new Date(iso), 'yyyy-MM-dd HH');

const SOURCE_LABELS: Record<string, string> = {
  facebook: 'Facebook', instagram: 'Instagram', whatsapp: 'WhatsApp', manual: 'Manual (admin)', organic: 'Direct / Organic',
};

/** Where an order came from: ad click id first, then the saved source, then utm_source on the landing page. */
export function orderSource(o: Pick<OrderRow, 'fb_click_id' | 'fbc' | 'fb_source' | 'meta_landing_url'>): string {
  if (o.fb_click_id || o.fbc) return 'Facebook Ads';
  let utm = '';
  if (o.meta_landing_url) {
    try { utm = new URL(o.meta_landing_url, 'https://x.invalid').searchParams.get('utm_source') || ''; } catch { /* ignore */ }
  }
  if (utm) {
    const u = utm.toLowerCase();
    if (u === 'fb' || u.includes('facebook')) return 'Facebook';
    if (u.includes('google')) return 'Google';
    if (u === 'ig' || u.includes('instagram')) return 'Instagram';
    return utm.charAt(0).toUpperCase() + utm.slice(1);
  }
  if (o.fb_source && SOURCE_LABELS[o.fb_source]) return SOURCE_LABELS[o.fb_source];
  return 'Direct / Organic';
}

/**
 * Everything the top of the dashboard shows for a period, from two read-only queries:
 * orders (current + previous period) and new customers. Revenue uses the same sale
 * statuses as the rest of the admin (confirmed, shipped, delivered).
 */
export function useDashboardAnalytics(range: DashboardRange, enabled = true) {
  return useQuery({
    queryKey: ['admin-dashboard-analytics', range],
    enabled,
    staleTime: 60_000,
    placeholderData: (prev) => prev,
    queryFn: () => adminSecondaryGate(async (): Promise<DashboardAnalytics> => {
      const { start, end, prevStart, prevEnd } = dashboardPeriods(range);
      const [orders, customers] = await Promise.all([
        fetchAll<OrderRow>((from, to) => supabase.from('orders')
          .select('id, status, total, created_at, confirmed_at, fb_click_id, fbc, fb_source, meta_landing_url')
          .eq('is_deleted', false)
          .gte('created_at', prevStart.toISOString())
          .lte('created_at', end.toISOString())
          .order('created_at', { ascending: true })
          .order('id', { ascending: true })
          .range(from, to) as unknown as PromiseLike<{ data: OrderRow[] | null; error: unknown }>),
        fetchAll<{ created_at: string }>((from, to) => supabase.from('customers')
          .select('created_at')
          .gte('created_at', prevStart.toISOString())
          .lte('created_at', end.toISOString())
          .order('created_at', { ascending: true })
          .range(from, to) as unknown as PromiseLike<{ data: { created_at: string }[] | null; error: unknown }>),
      ]);

      const inCurr = (iso: string) => { const d = new Date(iso); return d >= start && d <= end; };
      const inPrev = (iso: string) => { const d = new Date(iso); return d >= prevStart && d <= prevEnd; };
      const curr = orders.filter((o) => inCurr(o.created_at));
      const prev = orders.filter((o) => inPrev(o.created_at));
      const placed = (rows: OrderRow[]) => rows.filter((o) => o.status !== 'abandoned');
      const sales = (rows: OrderRow[]) => rows.filter((o) => isSaleStatus(o.status));
      const sum = (rows: OrderRow[]) => rows.reduce((s, o) => s + Number(o.total || 0), 0);

      // Today: one bucket per hour; longer ranges: one per day.
      const hourly = range === '1d';
      const bucketOf = hourly ? hourKey : dayKey;
      const days = hourly
        ? Array.from({ length: 24 }, (_, h) => `${dayKey(start)} ${String(h).padStart(2, '0')}`)
        : eachDayOfInterval({ start, end }).map((d) => dayKey(d));
      const byDay = new Map(days.map((k) => [k, { revenue: 0, orders: 0, saleCount: 0, customers: 0, delivered: 0, finished: 0 }]));
      const delivered = (st: string) => st === 'delivered';
      const finished = (st: string) => st === 'delivered' || st === 'partial_delivered' || st === 'returned';
      for (const o of curr) {
        const b = byDay.get(bucketOf(o.created_at));
        if (!b) continue;
        if (o.status !== 'abandoned') b.orders += 1;
        if (isSaleStatus(o.status)) { b.revenue += Number(o.total || 0); b.saleCount += 1; }
        if (finished(o.status)) { b.finished += 1; if (delivered(o.status)) b.delivered += 1; }
      }
      const currCustomers = customers.filter((c) => inCurr(c.created_at));
      for (const c of currCustomers) {
        const b = byDay.get(bucketOf(c.created_at));
        if (b) b.customers += 1;
      }
      const buckets = days.map((k) => ({ key: k, ...byDay.get(k)! }));

      const revenue = sum(sales(curr));
      const prevRevenue = sum(sales(prev));
      const orderCount = placed(curr).length;
      const prevOrderCount = placed(prev).length;
      const saleCount = sales(curr).length;
      const prevSaleCount = sales(prev).length;
      const aov = saleCount ? Math.round(revenue / saleCount) : 0;
      const prevAov = prevSaleCount ? Math.round(prevRevenue / prevSaleCount) : 0;
      const newCustomers = currCustomers.length;
      const prevCustomers = customers.filter((c) => inPrev(c.created_at)).length;

      const rate = (rows: OrderRow[]) => {
        const f = rows.filter((o) => finished(o.status)).length;
        return f ? Math.round((rows.filter((o) => delivered(o.status)).length / f) * 1000) / 10 : 0;
      };
      const success = rate(curr);
      const prevSuccess = rate(prev);

      const statusCounts = new Map<string, number>();
      for (const o of curr) statusCounts.set(o.status, (statusCounts.get(o.status) || 0) + 1);

      const sourceCounts = new Map<string, number>();
      for (const o of placed(curr)) {
        const s = orderSource(o);
        sourceCounts.set(s, (sourceCounts.get(s) || 0) + 1);
      }

      const confirmedStatuses = new Set(['confirmed', 'shipped', 'delivered', 'partial_delivered', 'returned']);
      const funnel = [
        { key: 'checkout', label: 'Checkout started', value: curr.length },
        { key: 'placed', label: 'Order placed', value: orderCount },
        { key: 'confirmed', label: 'Confirmed', value: curr.filter((o) => o.confirmed_at || confirmedStatuses.has(o.status)).length },
        { key: 'delivered', label: 'Delivered', value: curr.filter((o) => o.status === 'delivered' || o.status === 'partial_delivered').length },
      ];

      return {
        revenue: { value: revenue, previous: prevRevenue, change: pct(revenue, prevRevenue), series: buckets.map((b) => b.revenue) },
        orders: { value: orderCount, previous: prevOrderCount, change: pct(orderCount, prevOrderCount), series: buckets.map((b) => b.orders) },
        customers: { value: newCustomers, previous: prevCustomers, change: pct(newCustomers, prevCustomers), series: buckets.map((b) => b.customers) },
        aov: {
          value: aov, previous: prevAov, change: pct(aov, prevAov),
          series: buckets.map((b) => (b.saleCount ? Math.round(b.revenue / b.saleCount) : 0)),
        },
        deliverySuccess: {
          value: success, previous: prevSuccess,
          change: prevSuccess ? Math.round((success - prevSuccess) * 10) / 10 : null,
          series: buckets.map((b) => (b.finished ? Math.round((b.delivered / b.finished) * 100) : 0)),
        },
        daily: buckets.map((b) => ({
          date: hourly ? `${b.key.slice(11)}:00` : format(new Date(`${b.key}T12:00:00+06:00`), 'MMM dd'),
          revenue: b.revenue, orders: b.orders,
        })),
        statusSplit: [...statusCounts].map(([status, value]) => ({ status, value })).sort((a, b) => b.value - a.value),
        funnel,
        sources: [...sourceCounts].map(([label, value]) => ({ label, value })).sort((a, b) => b.value - a.value),
        placedOrderIds: placed(curr).filter((o) => o.status !== 'cancelled').map((o) => o.id),
      };
    }),
  });
}

export interface BestSeller {
  productId: string;
  name: string;
  quantity: number;
  revenue: number;
  imageUrl: string | null;
}

/** Top 5 products by units in the period's placed orders (cancelled and incomplete left out). */
export function useBestSellers(range: DashboardRange, orderIds: string[] | undefined) {
  return useQuery({
    queryKey: ['admin-dashboard-best-sellers', range, orderIds?.length ?? -1, orderIds?.[0], orderIds?.[orderIds.length - 1]],
    enabled: !!orderIds,
    staleTime: 60_000,
    queryFn: () => adminSecondaryGate(async (): Promise<BestSeller[]> => {
      if (!orderIds?.length) return [];
      const items: { product_id: string; product_name: string; quantity: number; total: number | string }[] = [];
      // Chunks keep the request URL short.
      for (let i = 0; i < orderIds.length; i += 150) {
        const chunk = orderIds.slice(i, i + 150);
        const { data, error } = await supabase.from('order_items')
          .select('product_id, product_name, quantity, total').in('order_id', chunk);
        if (error) throw error;
        items.push(...((data || []) as typeof items));
      }
      const totals = new Map<string, BestSeller>();
      for (const it of items) {
        if (!it.product_id) continue;
        const t = totals.get(it.product_id) || { productId: it.product_id, name: it.product_name, quantity: 0, revenue: 0, imageUrl: null };
        t.quantity += Number(it.quantity || 0);
        t.revenue += Number(it.total || 0);
        totals.set(it.product_id, t);
      }
      const top = [...totals.values()].sort((a, b) => b.quantity - a.quantity || b.revenue - a.revenue).slice(0, 5);
      if (top.length) {
        const { data } = await supabase.from('product_images')
          .select('product_id, image_url, sort_order')
          .in('product_id', top.map((t) => t.productId))
          .order('sort_order', { ascending: true });
        for (const t of top) {
          t.imageUrl = (data || []).find((r: { product_id: string }) => r.product_id === t.productId)?.image_url || null;
        }
      }
      return top;
    }),
  });
}
