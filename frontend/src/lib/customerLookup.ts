import { useQuery } from '@tanstack/react-query';
import { FunctionsHttpError } from '@supabase/supabase-js';
import { supabase } from '@/integrations/supabase/client';

export interface CustomerCounts { orders: number; delivered: number; failed: number; last_order_at: string | null }
export interface CustomerLookupResult {
  found: boolean; name: string | null; address: string | null; shipping_zone: string | null;
  blocked: boolean; block_reason: string | null; courier_rating: number | null; counts: CustomerCounts;
  recent: Array<{ id: string; order_number: string | null; status: string; total: number | string; created_at: string }>;
}

async function call<T>(body: Record<string, unknown>): Promise<T> {
  const { data, error } = await supabase.functions.invoke('customer-lookup', { body });
  if (error) {
    let msg = error.message;
    if (error instanceof FunctionsHttpError) { try { msg = (await error.context.json())?.error || msg; } catch { /* not JSON */ } }
    throw new Error(msg);
  }
  return data as T;
}

/** 01XXXXXXXXX / 8801XXXXXXXXX → 1XXXXXXXXX (the same key the server uses), or null. */
export function phoneKey(phone: string | null | undefined): string | null {
  const d = (phone || '').replace(/[০-৯]/g, (c) => String('০১২৩৪৫৬৭৮৯'.indexOf(c))).replace(/\D/g, '');
  const m = d.length <= 13 ? d.match(/(?:880|0)?(1[3-9]\d{8})$/) : null;
  return m ? m[1] : null;
}

export const lookupCustomer = (phone: string, excludeId?: string) =>
  call<CustomerLookupResult>({ action: 'lookup', phone, ...(excludeId ? { exclude_id: excludeId } : {}) });

/** Real-order counts for the visible phones (one request per page), keyed by phoneKey(). */
export function useCustomerHistory(phones: string[], enabled = true) {
  const keys = [...new Set(phones.map(phoneKey).filter((k): k is string => !!k))].sort();
  return useQuery({
    queryKey: ['customer-history', keys],
    enabled: enabled && keys.length > 0,
    staleTime: 60_000,
    queryFn: () => call<{ history: Record<string, CustomerCounts> }>({ action: 'history', phones: keys.map((k) => '0' + k) }).then((r) => r.history),
  });
}

/** Earlier real orders of this customer, given the order being shown (the row itself is not "earlier"). */
export function earlierOrders(counts: CustomerCounts | undefined, rowStatus: string): number {
  if (!counts) return 0;
  return Math.max(0, counts.orders - (rowStatus === 'abandoned' ? 0 : 1));
}
