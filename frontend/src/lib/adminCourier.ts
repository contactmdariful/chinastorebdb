import { supabase } from '@/integrations/supabase/client';

export interface CourierCacheRow {
  phone: string;
  rating: number | null;
  total_deliveries: number | null;
  successful_deliveries: number | null;
  failed_deliveries: number | null;
  source: string | null;
  expires_at: string | null;
  cached_at: string | null;
  is_fallback: boolean | null;
  courier_data: unknown;
}
export const COURIER_CACHE_COLUMNS = 'phone,rating,total_deliveries,successful_deliveries,failed_deliveries,source,expires_at,cached_at,is_fallback,courier_data' as const;

export function courierPhone(phone: string) {
  const digits = phone.replace(/\D/g, '');
  if (digits.startsWith('880')) return digits;
  return digits.startsWith('0') ? `880${digits.slice(1)}` : `880${digits}`;
}

export function courierCacheState(row?: CourierCacheRow | null, now = Date.now()) {
  if (!row) return 'unavailable';
  if (!row.expires_at || !Number.isFinite(Date.parse(row.expires_at)) || Date.parse(row.expires_at) <= now) return 'stale';
  return 'cached';
}

// Shared only while a check is pending; private results stay in account-scoped React Query memory.
const pending = new Map<string, Promise<void>>();
export function refreshAdminCourier(phone: string, accountId: string, force = true) {
  const normalized = courierPhone(phone);
  const key = `${accountId}:${normalized}`;
  const existing = pending.get(key);
  if (existing) return existing;
  const request = supabase.functions.invoke('check-courier-history', { body: { phone: normalized, skipCache: force } })
    .then(({ data, error }) => {
      if (error) throw error;
      if (!data || data.success === false) throw new Error(data?.message || 'Courier history unavailable');
    }).finally(() => pending.delete(key));
  pending.set(key, request);
  return request;
}