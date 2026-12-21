import type { QueryClient } from '@tanstack/react-query';
import { supabase } from '@/integrations/supabase/client';

/** Courier panels need a moment before a new parcel's status (e.g. Steadfast in_review) is readable. */
export const CHECK_AFTER_BOOKING_MS = 8_000;
const MAX_IDS_PER_CALL = 25;

type Invoke = (orderIds: string[]) => Promise<unknown>;
const defaultInvoke: Invoke = (order_ids) => supabase.functions.invoke('sync-courier-status', { body: { order_ids } });

let queued = new Set<string>();
let timer: ReturnType<typeof setTimeout> | null = null;

/**
 * After a successful booking, read the courier's real first status once (same request as the
 * Refresh action), so the list shows "Waiting for Pickup" without a manual refresh or waiting for
 * the 30-minute sync. Bookings made close together (bulk shipping) share one request. Failures are
 * silent: the scheduled sync and the Refresh action still cover the order.
 */
export function checkCourierStatusAfterBooking(orderId: string, queryClient?: QueryClient, invoke: Invoke = defaultInvoke) {
  if (!orderId) return;
  queued.add(orderId);
  if (timer) clearTimeout(timer);
  timer = setTimeout(async () => {
    const ids = [...queued];
    queued = new Set();
    timer = null;
    for (let i = 0; i < ids.length; i += MAX_IDS_PER_CALL) {
      try { await invoke(ids.slice(i, i + MAX_IDS_PER_CALL)); } catch { /* covered by scheduled sync */ }
    }
    await queryClient?.invalidateQueries({ queryKey: ['admin-orders'] });
  }, CHECK_AFTER_BOOKING_MS);
}
