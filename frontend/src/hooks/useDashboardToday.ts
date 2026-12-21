import { useMemo } from 'react';
import { useQuery } from '@tanstack/react-query';
import { useCourierListEvidence } from '@/hooks/useCourierListEvidence';
import { supabase } from '@/integrations/supabase/client';
import { startOfDay } from '@/lib/bdDate';
import { isSaleStatus } from '@/lib/salesLogic';
import { adminSecondaryGate } from '@/lib/requestGate';
import { ORDER_SUMMARY_BATCH, ORDER_SUMMARY_COLUMNS, type OrderSummaryRow } from '@/lib/orderSummary';
import { WORK_STAGES, COURIER_ALERT_STAGES } from '@/lib/workStages';
import { LOW_STOCK_THRESHOLD } from '@/hooks/useAdminAlerts';

/**
 * Work-queue counts for the dashboard, from the same light order list, courier evidence and cache keys
 * the Orders page uses, so the numbers match the queues there.
 */
export function useOrderQueues(userId: string | undefined) {
  const rows = useQuery({
    queryKey: ['admin-orders', userId, 'summary'],
    enabled: !!userId,
    staleTime: 30_000,
    queryFn: async ({ signal }) => {
      const out: OrderSummaryRow[] = [];
      for (let from = 0; ; from += ORDER_SUMMARY_BATCH) {
        const { data, error } = await supabase
          .from('orders')
          .select(ORDER_SUMMARY_COLUMNS)
          .eq('is_deleted', false)
          .order('created_at', { ascending: false })
          .order('id', { ascending: false })
          .range(from, from + ORDER_SUMMARY_BATCH - 1)
          .abortSignal(signal);
        if (error) throw error;
        out.push(...(data as unknown as OrderSummaryRow[]));
        if (!data || data.length < ORDER_SUMMARY_BATCH) return out;
      }
    },
  });
  const shippedKey = (rows.data ?? []).filter((o) => o.status === 'shipped').map((o) => o.id).sort().join(',');
  const shippedIds = useMemo(() => (shippedKey ? shippedKey.split(',') : []), [shippedKey]);
  const evidence = useCourierListEvidence(userId, shippedIds);

  const data = useMemo(() => {
    if (!rows.data) return undefined;
    const counts: Record<string, number> = Object.fromEntries(WORK_STAGES.map((s) => [s.key, 0]));
    // Courier alerts: parcels that need someone to look (stuck or unclear booking, delivery waiting for
    // approval, coming back, no current update, or a courier note).
    const alertQueues: Record<string, number> = {};
    let alerts = 0;
    let notes = 0;
    for (const raw of rows.data) {
      if (raw.status === 'abandoned') continue;
      const ev = evidence.data?.get(raw.id);
      const row = { ...raw, courier_stage: raw.status === 'shipped' ? (evidence.isError ? 'unknown' as const : ev?.stage) : undefined, courier_note: !!ev?.note };
      for (const s of WORK_STAGES) if (s.match(row)) counts[s.key] += 1;
      const flagged = COURIER_ALERT_STAGES.find((k) => WORK_STAGES.find((s) => s.key === k)?.match(row));
      if (flagged) alertQueues[flagged] = (alertQueues[flagged] || 0) + 1;
      if (ev?.note) notes += 1;
      if (flagged || ev?.note) alerts += 1;
    }
    const firstQueue = COURIER_ALERT_STAGES.find((k) => alertQueues[k]) ?? 'in_transit';
    return { counts, courierAlerts: { total: alerts, notes, byQueue: alertQueues, firstQueue }, courierLoading: shippedIds.length > 0 && evidence.isPending };
  }, [rows.data, evidence.data, evidence.isError, evidence.isPending, shippedIds.length]);

  return { data, isPending: rows.isPending };
}

/** Orders whose status became Delivered today (Dhaka day), from the order history. */
async function fetchDeliveredTodayIds(): Promise<string[]> {
  const since = startOfDay(new Date()).toISOString();
  const { data, error } = await supabase.from('order_events').select('order_id').eq('field', 'status').eq('new_value', 'delivered').gte('created_at', since).limit(5000);
  if (error) throw error;
  return [...new Set((data || []).map((e: { order_id: string }) => e.order_id))];
}

/** Same list the dashboard's "Delivered today" number counts, so the card and the Orders queue agree. */
export function useDeliveredTodayIds(userId: string | undefined) {
  return useQuery({ queryKey: ['admin-delivered-today-ids', userId], enabled: !!userId, staleTime: 60_000, queryFn: fetchDeliveredTodayIds });
}

export interface TodayStats {
  orders: number;
  /** Value of every order placed today (pending included). */
  placedValue: number;
  /** Value of today's orders that are confirmed, shipped or delivered. */
  confirmedValue: number;
  confirmedToday: number;
  deliveredToday: number;
}

/** Today (Dhaka day): orders placed, their value, and confirmations / deliveries that happened today. */
export function useTodayStats(enabled: boolean) {
  return useQuery({
    queryKey: ['admin-dashboard-today'],
    enabled,
    staleTime: 60_000,
    queryFn: () => adminSecondaryGate(async (): Promise<TodayStats> => {
      const since = startOfDay(new Date()).toISOString();
      const [placed, confirmed, delivered] = await Promise.all([
        supabase.from('orders').select('status, total').eq('is_deleted', false).neq('status', 'abandoned').gte('created_at', since).limit(5000),
        supabase.from('orders').select('id', { count: 'exact', head: true }).eq('is_deleted', false).gte('confirmed_at', since),
        supabase.from('order_events').select('order_id').eq('field', 'status').eq('new_value', 'delivered').gte('created_at', since).limit(5000),
      ]);
      if (placed.error) throw placed.error;
      const rows = (placed.data || []) as { status: string; total: number | string }[];
      return {
        orders: rows.length,
        placedValue: rows.reduce((s, o) => s + Number(o.total || 0), 0),
        confirmedValue: rows.filter((o) => isSaleStatus(o.status)).reduce((s, o) => s + Number(o.total || 0), 0),
        confirmedToday: confirmed.error ? 0 : confirmed.count || 0,
        deliveredToday: delivered.error ? 0 : new Set((delivered.data || []).map((e: { order_id: string }) => e.order_id)).size,
      };
    }),
  });
}

export interface StockSummary {
  variants: number;
  inStock: number;
  low: number;
  out: number;
}

/** Variant stock split the same way as the Inventory page (low = 1–5, out = 0). */
export function useStockSummary(enabled: boolean) {
  return useQuery({
    queryKey: ['admin-dashboard-stock'],
    enabled,
    staleTime: 60_000,
    queryFn: () => adminSecondaryGate(async (): Promise<StockSummary> => {
      const stocks: number[] = [];
      for (let from = 0; ; from += 1000) {
        const { data, error } = await supabase.from('product_variants').select('stock').order('id').range(from, from + 999);
        if (error) throw error;
        stocks.push(...(data || []).map((r: { stock: number }) => Number(r.stock || 0)));
        if (!data || data.length < 1000) break;
      }
      return {
        variants: stocks.length,
        out: stocks.filter((s) => s <= 0).length,
        low: stocks.filter((s) => s > 0 && s <= LOW_STOCK_THRESHOLD).length,
        inStock: stocks.filter((s) => s > LOW_STOCK_THRESHOLD).length,
      };
    }),
  });
}
