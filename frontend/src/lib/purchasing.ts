import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { supabase } from '@/integrations/supabase/client';

export interface Supplier { id: string; name: string; phone: string | null; address: string | null; note: string | null; is_active: boolean; received_total: number; paid_total: number; due: number }
export interface PurchaseRow {
  id: string; po_number: number; supplier_id: string; supplier_name: string; status: 'ordered' | 'received' | 'cancelled';
  ordered_at: string; expected_at: string | null; received_at: string | null; note: string | null; total: number; units: number; paid: number; late: boolean;
}
export interface PurchaseItem { id: string; product_id: string; product_name: string; variant_id: string | null; qty: number; unit_cost: number | string; landed_unit_cost: number | string | null; prev_avg_cost: number | string | null; new_avg_cost: number | string | null }
export interface PurchaseDetail {
  id: string; po_number: number; supplier_id: string; status: PurchaseRow['status']; ordered_at: string; expected_at: string | null; received_at: string | null;
  extra_cost: number; note: string | null; items: PurchaseItem[]; payments: Array<{ id: string; amount: number | string; paid_at: string; method: string | null; note: string | null }>;
  goods: number; total: number; paid: number;
}
export interface PurchasingOverview { suppliers: Supplier[]; orders: PurchaseRow[]; due_total: number }
export interface DraftItem { product_id: string; variant_id: string | null; qty: number; unit_cost: number }

async function call<T>(body: Record<string, unknown>): Promise<T> {
  const { data, error } = await supabase.functions.invoke('purchasing', { body });
  const msg = (data as { error?: string } | null)?.error;
  if (error || msg) {
    let m = msg;
    if (!m && error && 'context' in error) { try { m = (await (error as { context: Response }).context.json())?.error; } catch { /* not JSON */ } }
    throw new Error(m || error?.message || 'Request failed');
  }
  return data as T;
}

export const STATUS_LABEL: Record<PurchaseRow['status'], string> = { ordered: 'On order', received: 'Received', cancelled: 'Cancelled' };
export const taka = (n: number | string) => `৳${Number(n).toLocaleString('en-US', { maximumFractionDigits: 2 })}`;
export const money = (n: number | string) => Math.round(Number(n) * 100) / 100;

/** What an order will cost per unit once the extra costs (freight etc.) are shared by item value: the same rule the server uses. */
export function landedPreview(items: Array<Pick<DraftItem, 'qty' | 'unit_cost'>>, extra: number): number[] {
  const value = items.reduce((s, i) => s + i.qty * i.unit_cost, 0);
  return items.map((i) => {
    if (i.qty <= 0) return 0;
    const share = value > 0 ? (extra * (i.qty * i.unit_cost)) / value : extra / Math.max(1, items.length);
    return money(i.unit_cost + share / i.qty);
  });
}

/** New average cost if this much arrives at this landed price while `onHand` units at `prev` are still unsold. */
export function averagePreview(onHand: number, prev: number | null, qty: number, landed: number): number {
  if (prev === null || onHand <= 0) return landed;
  return money((onHand * prev + qty * landed) / (onHand + qty));
}

export const draftTotal = (items: Array<Pick<DraftItem, 'qty' | 'unit_cost'>>, extra: number) => money(items.reduce((s, i) => s + i.qty * i.unit_cost, 0) + extra);

export const usePurchasing = () => useQuery({ queryKey: ['purchasing'], queryFn: () => call<PurchasingOverview>({ action: 'overview' }) });
export const usePurchase = (id: string | null) => useQuery({ queryKey: ['purchase', id], enabled: !!id, queryFn: () => call<PurchaseDetail>({ action: 'purchase', id }) });

export function usePurchasingActions() {
  const qc = useQueryClient();
  const done = () => { qc.invalidateQueries({ queryKey: ['purchasing'] }); qc.invalidateQueries({ queryKey: ['purchase'] }); qc.invalidateQueries({ queryKey: ['admin-inventory-variants'] }); qc.invalidateQueries({ queryKey: ['admin-products'] }); };
  const m = <V,>(fn: (v: V) => Promise<unknown>) => ({ mutationFn: fn, onSuccess: done });
  return {
    saveSupplier: useMutation(m((v: Partial<Supplier>) => call({ action: 'supplier_save', ...v }))),
    savePurchase: useMutation(m((v: { id?: string; supplier_id: string; ordered_at: string; expected_at: string | null; extra_cost: number; note: string | null; items: DraftItem[] }) => call<{ id: string; po_number: number }>({ action: 'purchase_save', ...v }))),
    receive: useMutation(m((id: string) => call({ action: 'purchase_receive', id }))),
    cancel: useMutation(m((id: string) => call({ action: 'purchase_cancel', id }))),
    pay: useMutation(m((v: { supplier_id: string; purchase_id?: string | null; amount: number; paid_at: string; method?: string | null; note?: string | null }) => call({ action: 'payment_add', ...v }))),
  };
}

export interface VariantOption { variant_id: string; product_id: string; label: string; stock: number; cost: number | null }

/** Every variant of the active products, with the current buying price (staff only). */
export function useVariantOptions() {
  return useQuery({
    queryKey: ['purchasing-variants'],
    staleTime: 60_000,
    queryFn: async () => {
      const { data, error } = await supabase.from('product_variants')
        .select('id, product_id, stock, products!inner(name_en, is_active), sizes(name), colors(name)').eq('products.is_active', true).order('product_id');
      if (error) throw error;
      const costs = await supabase.rpc('staff_product_costs' as never, {} as never);
      const byProduct = new Map<string, number | null>(((costs.data ?? []) as unknown as Array<{ product_id: string; cost_price: number | null }>).map((c) => [c.product_id, c.cost_price]));
      type Row = { id: string; product_id: string; stock: number; products: { name_en: string }; sizes: { name: string } | null; colors: { name: string } | null };
      return ((data ?? []) as unknown as Row[]).map((r): VariantOption => ({
        variant_id: r.id, product_id: r.product_id, stock: r.stock, cost: byProduct.get(r.product_id) ?? null,
        label: [r.products.name_en, [r.sizes?.name, r.colors?.name].filter(Boolean).join(' / ')].filter(Boolean).join(' — '),
      })).sort((a, b) => a.label.localeCompare(b.label));
    },
  });
}
