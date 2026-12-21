import { supabase } from '@/integrations/supabase/client';

type CostRow = { product_id: string; cost_price: number | string | null; extra_cost?: number | string | null };
const num = (v: number | string | null | undefined) => (v == null ? null : Number(v));

async function fetchRows(productIds?: readonly string[]): Promise<CostRow[]> {
  const ids = productIds ? [...new Set(productIds)] : null;
  if (ids && ids.length === 0) return [];
  const { data, error } = await supabase.rpc('staff_product_costs' as never, { _product_ids: ids } as never);
  if (error) throw error;
  return (data ?? []) as CostRow[];
}

/**
 * Purchase cost is staff-only (public.staff_product_costs checks the staff role); the products
 * table no longer exposes cost_price to customers. Returns product id → cost (null when unset).
 */
export async function fetchProductCosts(productIds?: readonly string[]): Promise<Map<string, number | null>> {
  const rows = await fetchRows(productIds);
  return new Map(rows.map((r) => [r.product_id, num(r.cost_price)]));
}

/** Adds cost_price and extra_cost (packaging & other, per piece) to product rows. */
export async function withProductCosts<T extends { id: string }>(rows: T[]): Promise<Array<T & { cost_price: number | null; extra_cost: number | null }>> {
  const costs = new Map((await fetchRows(rows.map((r) => r.id))).map((r) => [r.product_id, r]));
  return rows.map((r) => ({ ...r, cost_price: num(costs.get(r.id)?.cost_price), extra_cost: num(costs.get(r.id)?.extra_cost) }));
}
