import { supabase } from '@/integrations/supabase/client';
import { FunctionsHttpError } from '@supabase/supabase-js';
import { isPurchaseEligible } from '@/lib/purchaseEligibility';

/** Owner-scoped: Purchases are sent/resent only for orders placed from 22 Nov 2026 (Bangladesh time); the server enforces the same date. */
export const PURCHASE_SEND_FROM = '2026-11-21T18:00:00Z';
export type LivePurchaseState = 'sent' | 'failed' | 'not_sent' | 'not_eligible' | 'earlier_order';
export interface LivePurchase { state: LivePurchaseState; error?: string | null; sentAt?: string | null; attempts: number; missingCustomerDetails?: boolean }

/** Maps the stored Purchase row (or its absence) to what staff see. */
export function livePurchaseState(orderStatus: string, createdAt: string | undefined, row?: { status: string; error_message: string | null; sent_at: string | null; retry_count: number; event_id?: string | null; has_phone?: unknown } | null): LivePurchase {
  if (row?.status === 'sent') return { state: 'sent', sentAt: row.sent_at, attempts: row.retry_count + 1, missingCustomerDetails: !row.has_phone && !String(row.event_id || '').endsWith('_cd') };
  if (createdAt && Date.parse(createdAt) < Date.parse(PURCHASE_SEND_FROM)) return { state: 'earlier_order', attempts: row ? row.retry_count + 1 : 0 };
  if (!isPurchaseEligible(orderStatus)) return { state: 'not_eligible', attempts: row ? row.retry_count + 1 : 0 };
  if (row?.status === 'failed') return { state: 'failed', error: readableError(row.error_message), attempts: row.retry_count + 1 };
  return { state: 'not_sent', attempts: 0 };
}

export function readableError(raw?: string | null): string {
  if (!raw) return 'Meta did not accept the event.';
  try { const j = JSON.parse(raw); return j?.error?.error_user_msg || j?.error?.message || raw; } catch { return raw; }
}

/** Asks the server to send this order's single Purchase. The server checks staff access, status and duplicates. */
export async function sendPurchase(orderId: string, withCustomerDetails = false): Promise<{ ok: boolean; alreadySent?: boolean; testMode?: boolean; message?: string }> {
  const { data, error } = await supabase.functions.invoke('fb-purchase-event', { body: withCustomerDetails ? { order_id: orderId, with_customer_details: true } : { order_id: orderId } });
  if (error) {
    let msg = error.message;
    if (error instanceof FunctionsHttpError) { try { const j = await error.context.clone().json(); msg = j?.error || msg; } catch { /* keep default */ } }
    return { ok: false, message: msg };
  }
  if (data?.status === 'already_sent') return { ok: true, alreadySent: true };
  if (data?.status === 'skipped') return { ok: false, message: data.reason };
  return { ok: data?.success === true, testMode: data?.test_mode === true, message: data?.error };
}
