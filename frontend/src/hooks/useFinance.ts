import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { supabase } from '@/integrations/supabase/client';
import { invokeFunction } from '@/lib/teamFunction';
import { endOfMonth, format, startOfMonth, subMonths } from '@/lib/bdDate';

/**
 * Accounting numbers come from one place on the server (admin_finance_report): an order earns money
 * only when it is delivered, and its profit is sale − product cost − packaging/other cost − the courier's
 * real charge − the COD fee. Returned parcels count as a loss (courier charge + packaging).
 */
export interface FinanceOrderRow {
  id: string;
  order_number: string | number | null;
  status: string;
  kind: 'earned' | 'returned' | 'pipeline' | 'other';
  created_at: string;
  delivered_at: string | null;
  sales: number;
  customer_shipping: number;
  goods_cost: number;
  extra_cost: number;
  courier_charge: number | null;
  courier_charge_known: boolean;
  courier_charge_source: string | null;
  cod_charge: number;
  delivery_gap: number | null;
  profit: number | null;
  missing_cost: boolean;
  total: number;
  /** Confirmed / shipped: what it should earn once delivered. */
  expected?: boolean;
}

export interface FinanceConfig {
  cod_fee_percent: number;
  estimate_inside_dhaka: number;
  estimate_outside_dhaka: number;
}

export const FINANCE_DEFAULTS: FinanceConfig = { cod_fee_percent: 1, estimate_inside_dhaka: 155, estimate_outside_dhaka: 175 };

export interface FinanceReport {
  from: string;
  to: string;
  delivered_orders: number;
  sales: number;
  customer_shipping: number;
  revenue: number;
  goods_cost: number;
  extra_cost: number;
  courier_charge: number;
  delivery_gap: number;
  cod_charge: number;
  order_profit: number;
  returned_orders: number;
  return_loss: number;
  other_income: number;
  expenses: number;
  expenses_by_category: { category: string; amount: number }[];
  ad_spend: number;
  /** Ad spend we could not convert to taka (no dollar rate saved). */
  ad_spend_unconverted: number;
  net_profit: number;
  estimated_courier_orders: number;
  missing_cost_orders: number;
  pipeline_orders: number;
  pipeline_value: number;
  config: FinanceConfig;
  orders?: FinanceOrderRow[];
}

export type SeriesBy = 'day' | 'week' | 'month';

export interface FinanceSeriesRow {
  start: string;
  end: string;
  in_progress?: boolean;
  orders_placed: number;
  delivered: number;
  returned: number;
  sales: number;
  customer_shipping: number;
  revenue: number;
  goods_cost: number;
  courier: number;
  cod: number;
  delivery_gap: number;
  order_profit: number;
  return_loss: number;
  ad_spend: number;
  other_income: number;
  expenses: number;
  net_profit: number;
}

export interface FinanceSeries {
  by: SeriesBy;
  from: string;
  to: string;
  rows: FinanceSeriesRow[];
  total: Omit<FinanceSeriesRow, 'start' | 'end' | 'in_progress'>;
  ad_spend_unconverted: number;
}

export interface FinanceRange { startDate: string; endDate: string }

async function fetchReport(from: string, to: string, withOrders = false): Promise<FinanceReport> {
  const { data, error } = await supabase.rpc('admin_finance_report' as never, { _from: from, _to: to, _with_orders: withOrders } as never);
  if (error) throw error;
  return data as unknown as FinanceReport;
}

export function useFinanceReport(range: FinanceRange, opts: { withOrders?: boolean; enabled?: boolean } = {}) {
  return useQuery({
    queryKey: ['finance-report', range.startDate, range.endDate, !!opts.withOrders],
    enabled: opts.enabled ?? true,
    staleTime: 60_000,
    queryFn: () => fetchReport(range.startDate, range.endDate, opts.withOrders),
  });
}

/** One row per day / week (Saturday–Friday) / month for the range, plus a total row. */
export function useFinanceSeries(range: FinanceRange, by: SeriesBy) {
  return useQuery({
    queryKey: ['finance-report', 'series', range.startDate, range.endDate, by],
    staleTime: 60_000,
    placeholderData: (prev) => prev,
    queryFn: async () => {
      const { data, error } = await supabase.rpc('admin_finance_series' as never, { _from: range.startDate, _to: range.endDate, _by: by } as never);
      if (error) throw error;
      return data as unknown as FinanceSeries;
    },
  });
}

/** Net profit per calendar month (Dhaka), oldest first. */
export function useFinanceTrend(months = 6) {
  return useQuery({
    queryKey: ['finance-trend', months],
    staleTime: 5 * 60_000,
    queryFn: async () => {
      const now = new Date();
      const list = Array.from({ length: months }, (_, i) => subMonths(now, months - 1 - i));
      return Promise.all(list.map(async (m) => {
        const r = await fetchReport(format(startOfMonth(m), 'yyyy-MM-dd'), format(endOfMonth(m), 'yyyy-MM-dd'));
        return { month: format(m, 'MMM yy'), sales: r.revenue, profit: r.net_profit, orders: r.delivered_orders };
      }));
    },
  });
}

export function useOrderFinance(orderId: string | undefined, enabled = true) {
  return useQuery({
    queryKey: ['order-finance', orderId],
    enabled: !!orderId && enabled,
    queryFn: async () => {
      const { data, error } = await supabase.rpc('admin_order_finance' as never, { _order_id: orderId } as never);
      if (error) throw error;
      return data as unknown as FinanceOrderRow;
    },
  });
}

/** Money rows for the orders on one page of the order list (accounting staff only). */
export function useOrdersFinance(orderIds: string[], enabled: boolean) {
  const key = orderIds.join(',');
  return useQuery({
    queryKey: ['order-finance', 'list', key],
    enabled: enabled && orderIds.length > 0,
    staleTime: 60_000,
    placeholderData: (prev) => prev,
    queryFn: async () => {
      const { data, error } = await supabase.rpc('admin_orders_finance' as never, { _order_ids: orderIds.slice(0, 200) } as never);
      if (error) throw error;
      return new Map(((data ?? []) as unknown as FinanceOrderRow[]).map((r) => [r.id, r]));
    },
  });
}

function useInvalidateFinance() {
  const client = useQueryClient();
  return () => {
    for (const key of ['finance-report', 'finance-trend', 'order-finance']) client.invalidateQueries({ queryKey: [key] });
  };
}

export function useSetCourierCharge() {
  const invalidate = useInvalidateFinance();
  return useMutation({
    mutationFn: async (v: { orderId: string; courierCharge: number; codCharge?: number | null }) => {
      const args: Record<string, unknown> = { _order_id: v.orderId, _courier_charge: v.courierCharge };
      if (v.codCharge !== undefined && v.codCharge !== null) args._cod_charge = v.codCharge;
      const { data, error } = await supabase.rpc('staff_set_courier_charge' as never, args as never);
      if (error) throw error;
      return data as unknown as FinanceOrderRow;
    },
    onSuccess: invalidate,
  });
}

export interface StatementOrder {
  order_id: string;
  order_number: string | number | null;
  our_status: string;
  courier_status: string;
  shipping_charge: number;
  cod_charge: number;
  cod_amount: number;
  customer_paid_shipping: number;
  previous_charge: number | null;
  status_mismatch: string | null;
}

export interface StatementResult {
  payment_ref: string | null;
  rows: number;
  matched: number;
  applied?: number;
  unmatched: { consignment_id: string; tracking_code: string; delivery_status: string; shipping_charge: number }[];
  shipping_charge_total: number;
  cod_charge_total: number;
  cod_total: number;
  orders: StatementOrder[];
}

export function useCourierStatement() {
  const invalidate = useInvalidateFinance();
  return useMutation({
    mutationFn: (v: { action: 'preview' | 'apply'; fileName: string; fileBase64: string }) =>
      invokeFunction<StatementResult>('courier-statement', { action: v.action, file_name: v.fileName, file_base64: v.fileBase64 }),
    onSuccess: (_d, v) => { if (v.action === 'apply') invalidate(); },
  });
}

export interface CourierPayment {
  payment_id: string;
  method: string | null;
  status: string | null;
  amount: number;
  due_bills: number;
  charges: number;
  total: number;
  parcels: number;
  matched_orders: number;
  requested_at: string | null;
  paid_at: string | null;
  synced_at: string | null;
}

export function useCourierPayments() {
  return useQuery({
    queryKey: ['courier-payments'],
    staleTime: 60_000,
    queryFn: async () => {
      const { data, error } = await supabase.rpc('admin_courier_payments' as never);
      if (error) throw error;
      return (data ?? []) as unknown as CourierPayment[];
    },
  });
}

export interface PayoutSyncResult { payments: number; fetched: number; parcels: number; orders_updated: number; unmatched: number; errors: string[] }

export function useSyncCourierPayments() {
  const client = useQueryClient();
  const invalidate = useInvalidateFinance();
  return useMutation({
    mutationFn: (full: boolean) => invokeFunction<PayoutSyncResult>('courier-payments', { full }),
    onSuccess: () => { invalidate(); client.invalidateQueries({ queryKey: ['courier-payments'] }); },
  });
}

export function fileToBase64(file: File): Promise<string> {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => resolve(String(reader.result).split(',')[1] ?? '');
    reader.onerror = () => reject(reader.error);
    reader.readAsDataURL(file);
  });
}

export const taka = (n: number | null | undefined) => `৳${Math.round(Number(n || 0)).toLocaleString('en-US')}`;

export interface ProductProfitRow { product_id: string; name: string; orders: number; units: number; sales: number; cost: number; gross_profit: number; returned_units: number; missing_cost: boolean }
export interface AdProfitRow {
  ad_id: string; ad_name: string; adset_name: string; campaign_id: string; campaign_name: string; spend: number; clicks: number;
  placed: number; delivered: number; returned: number; revenue: number; order_profit: number; return_loss: number; net_after_ads: number;
}
export interface CourierZoneRow { zone: 'inside_dhaka' | 'outside_dhaka'; delivered: number; returned: number; courier_charge: number; cod_charge: number; customer_paid: number; estimated: number; avg_charge: number; success_rate: number | null }
export interface CourierMoney {
  from: string; to: string; zones: CourierZoneRow[]; cash_collected: number; courier_charges: number; cod_charges: number;
  received: number; payouts: number; waiting: number | null; in_transit_value: number;
}
interface BreakdownMap { products: { rows: ProductProfitRow[] }; ads: { rows: AdProfitRow[]; ad_spend_unconverted: number }; courier: CourierMoney }

/** Products, ads or courier money for a range (accounting staff only). */
export function useFinanceBreakdown<K extends keyof BreakdownMap>(kind: K, range: FinanceRange) {
  return useQuery({
    queryKey: ['finance-report', 'breakdown', kind, range.startDate, range.endDate],
    staleTime: 60_000,
    placeholderData: (prev) => prev,
    queryFn: async () => {
      const { data, error } = await supabase.rpc('admin_finance_breakdown' as never, { _from: range.startDate, _to: range.endDate, _kind: kind } as never);
      if (error) throw error;
      return data as unknown as BreakdownMap[K];
    },
  });
}

export interface MonthClosing { month: string; net_profit: number; closed_at: string; closed_by: string | null; snapshot: FinanceReport & { courier?: CourierMoney } }

export function useFinanceClosings() {
  return useQuery({
    queryKey: ['finance-report', 'closings'],
    queryFn: async () => {
      const { data, error } = await supabase.rpc('admin_finance_closings' as never, {} as never);
      if (error) throw error;
      return (data ?? []) as unknown as MonthClosing[];
    },
  });
}

export function useCloseMonth() {
  const client = useQueryClient();
  return useMutation({
    mutationFn: async (v: { month: string; reopen?: boolean }) => {
      const { error } = await supabase.rpc('admin_finance_close' as never, { _month: v.month, ...(v.reopen ? { _reopen: true } : {}) } as never);
      if (error) throw error;
    },
    onSuccess: () => client.invalidateQueries({ queryKey: ['finance-report', 'closings'] }),
  });
}
