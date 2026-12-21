import { supabase } from '@/integrations/supabase/client';

/** Calls /functions/v1/customer-portal (signed-in customer only). Throws the server's message on failure. */
export async function portal<T = Record<string, unknown>>(action: string, body: Record<string, unknown> = {}): Promise<T> {
  const { data, error } = await supabase.functions.invoke('customer-portal', { body: { action, ...body } });
  let message = '';
  if (error) {
    // supabase-js hides the JSON body of a non-2xx answer inside error.context
    try { message = (await (error as { context?: Response }).context?.json?.())?.error ?? ''; } catch { /* not JSON */ }
    throw new Error(message || error.message || 'Something went wrong');
  }
  if ((data as { error?: string } | null)?.error) throw new Error((data as { error: string }).error);
  return data as T;
}

export interface PortalItem {
  id: string; product_id: string; slug: string | null; product_name: string; product_price: number;
  size: string | null; color: string | null; quantity: number; total: number; image_url: string | null;
}
export interface ReturnRequest {
  id: string; order_id: string; reason: string; details: string | null; status: string; staff_note: string | null;
  created_at: string; resolved_at: string | null; order_number?: string; order_total?: number;
  items: { order_item_id: string; quantity: number }[] | null;
}
export interface PortalOrder {
  id: string; order_number: string; status: string; payment_status: string; created_at: string; updated_at: string;
  confirmed_at: string | null; delivered_at: string | null; total: number; subtotal: number; shipping_cost: number;
  shipping_zone: string; discount_amount: number | null; discount_note: string | null; customer_name: string;
  customer_phone: string; customer_address: string; notes: string | null; tracking_code: string | null;
  advance_payment_status: string; advance_payment_amount: number | null; advance_payment_method: string | null;
  return_status: string | null; cod_collected: number | null;
  items: PortalItem[]; history: { status: string; at: string }[];
  return_request: ReturnRequest | null; can_request_return: boolean;
}
export interface PortalProduct { id: string; name: string; slug: string; price: number; compare_price: number | null; image_url: string | null; in_stock?: boolean }
export interface PortalAddress { id: string; label: string; name: string; phone: string; address: string; city: string | null; area: string | null; is_default: boolean }

export const taka = (n: number | string | null | undefined) => `৳${Math.round(Number(n ?? 0)).toLocaleString('en-US')}`;

export const STATUS_LABEL: Record<string, string> = {
  pending: 'Pending', confirmed: 'Confirmed', shipped: 'In Transit', delivered: 'Delivered', cancelled: 'Cancelled',
  returned: 'Returned', partial_delivered: 'Partially Delivered', abandoned: 'Incomplete',
};
export const STATUS_TONE: Record<string, string> = {
  pending: 'bg-amber-50 text-amber-800 border-amber-200', confirmed: 'bg-blue-50 text-blue-700 border-blue-200',
  shipped: 'bg-sky-50 text-sky-700 border-sky-200', delivered: 'bg-green-50 text-green-700 border-green-200',
  cancelled: 'bg-red-50 text-red-700 border-red-200', returned: 'bg-gray-100 text-gray-700 border-gray-200',
  partial_delivered: 'bg-orange-50 text-orange-700 border-orange-200',
};

/** The four-step journey shown on tracking: when each step happened, and what is the current one. */
export function journey(o: Pick<PortalOrder, 'status' | 'created_at' | 'history' | 'confirmed_at' | 'delivered_at'>) {
  const at = (st: string) => o.history.find((h) => h.status === st)?.at ?? null;
  const steps = [
    { key: 'pending', label: 'Order Placed', at: o.created_at },
    { key: 'confirmed', label: 'Confirmed', at: at('confirmed') ?? o.confirmed_at },
    { key: 'shipped', label: 'In Transit', at: at('shipped') },
    { key: 'delivered', label: 'Delivered', at: at('delivered') ?? at('partial_delivered') ?? o.delivered_at },
  ];
  const rank: Record<string, number> = { pending: 0, confirmed: 1, shipped: 2, delivered: 3, partial_delivered: 3, returned: 3 };
  // a cancelled order stops at the last step it reached
  const reached = o.status === 'cancelled'
    ? Math.max(0, ...o.history.map((h) => rank[h.status] ?? 0))
    : rank[o.status] ?? 0;
  return { steps, reached, ended: o.status === 'cancelled' ? 'Cancelled' : o.status === 'returned' ? 'Returned' : null };
}
