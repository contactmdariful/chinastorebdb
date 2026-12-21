import { supabase } from '@/integrations/supabase/client';
import type { FinanceOrder, ParcelCost, Provider } from '../ledger';
import type { ActualChargeEvidence } from '../finance';
export interface Filters { area: string; provider: string; state: string; above: number | null }
export interface FinanceRow {
 id: string; order_number: string; status: string; area: string | null; product_price: number;
 customer_delivery_charge: number; collected_delivery_charge: number | null; parcel_count: number; confirmed_parcels: number;
 actual: number | null; estimate: number | null; known_actual_subtotal: number | null; changed: boolean; charge_at: string | null;
}
export interface Summary {
 totals: { orders: number; confirmed_orders: number; pending_orders: number; billed: number | null; collected: number | null;
 actual_confirmed_subtotal: number | null; estimated_subtotal: number | null; estimated_orders: number; absorbed: number | null; surplus: number | null; changed_orders: number };
 areas: { area: string; orders: number; confirmed: number; actual: number | null }[];
 providers: { provider: string; parcels: number; confirmed: number; actual: number | null }[];
}
interface Response { data: unknown; error: unknown; count?: number }
interface Query extends PromiseLike<Response> {
 select(columns: string, options?: { count: 'exact' }): Query;
 eq(field: string, value: unknown): Query; is(field: string, value: null): Query; not(field: string, operator: string, value: unknown): Query;
 gt(field: string, value: number): Query; order(field: string, options?: { ascending: boolean }): Query; range(from: number, to: number): Query;
}
const table = (name: string) => (supabase.from as unknown as (name: string) => Query)(name);
const rpc = supabase.rpc.bind(supabase) as unknown as (name: string, args: Record<string, unknown>) => PromiseLike<Response>;
export async function fetchPage(f: Filters, page: number): Promise<{ rows: FinanceRow[]; count: number }> {
  const result = await rpc('courier_finance_page', { _area: f.area || null, _provider: f.provider || null, _state: f.state, _threshold: f.above, _page: page });
  if (result.error) throw new Error('finance_unavailable');
  return result.data as { rows: FinanceRow[]; count: number };
}
export async function fetchSummary(f: Filters): Promise<Summary> {
  const result = await rpc('courier_finance_summary', { _area: f.area || null, _provider: f.provider || null, _state: f.state, _threshold: f.above });
  if (result.error) throw new Error('finance_unavailable'); return result.data as Summary;
}
export async function fetchOrder(orderId: string): Promise<FinanceOrder | null> {
  const response = await table('courier_finance_orders').select('*').eq('id',orderId).range(0,0);
  if (response.error) throw new Error('finance_unavailable');
  const row = (response.data as FinanceRow[] | null)?.[0]; if (!row) return null;
  // Bounded per-order paging avoids silently dropping the 1001st parcel; normal orders return one page.
  const parcels: ParcelCost[] = [];
  for (let start=0; ; start+=100) {
    const p = await table('courier_finance_parcels').select('*').eq('order_id',orderId).order('id').range(start,start+99);
    if (p.error) throw new Error('finance_unavailable');
    const rows = (p.data ?? []) as { id: string; order_id: string; provider: Provider; account_id: string; consignment_id: string; estimate: number | null; estimate_reference: string | null; charge: ActualChargeEvidence | null; revision: number; changed: boolean }[];
    parcels.push(...rows.map(p => ({ id:p.id,orderId:p.order_id,provider:p.provider,accountId:p.account_id,consignmentId:p.consignment_id,estimate:p.estimate,estimateReference:p.estimate_reference,charge:p.charge,revision:p.revision,changed:p.changed })));
    if (rows.length<100) break;
    if (start>=900) throw new Error('parcel_limit_review_required');
  }
  return { id:row.id,number:row.order_number,productPrice:Number(row.product_price),customerDeliveryCharge:Number(row.customer_delivery_charge),collectedDeliveryCharge:row.collected_delivery_charge,area:row.area,parcels };
}
export interface HistoryRow { id: string; parcel_id: string; source: string; evidence_reference: string; event_at: string; received_at: string; previous: ActualChargeEvidence | { estimate: number } | null; updated: ActualChargeEvidence | { estimate: number }; result: string; kind: string }
export async function fetchHistory(parcelId: string, page: number): Promise<HistoryRow[]> {
  const r = await table('courier_finance_events').select('*').eq('parcel_id',parcelId).order('received_at',{ ascending:false }).order('id',{ ascending:false }).range(page*50,page*50+49);
  if (r.error) throw new Error('history_unavailable'); return (r.data ?? []) as HistoryRow[];
}
