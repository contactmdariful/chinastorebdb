import { supabase } from '@/integrations/supabase/client';

// Phase 3C-A staff RPCs (not in generated types until the migration is promoted).
type Rpc = (fn: string, args: Record<string, unknown>) => Promise<{ data: unknown; error: { message: string } | null }>;
const rpc = supabase.rpc.bind(supabase) as unknown as Rpc;

async function call<T>(fn: string, args: Record<string, unknown>): Promise<T> {
  const { data, error } = await rpc(fn, args);
  if (error) throw new Error(error.message);
  return data as T;
}

export const startCall = (orderId: string) => call<{ success: boolean }>('staff_start_call', { _order_id: orderId });

export const recordCallOutcome = (orderId: string, outcome: string, note?: string, cancelReason?: string) =>
  call<{ success: boolean; status: string; call_status?: string; follow_up_at?: string | null }>('staff_record_call_outcome', {
    _order_id: orderId, _outcome: outcome, _note: note || null, _cancel_reason: cancelReason || null,
  });

export const cancelOrderWithReason = (orderId: string, reason: string, courierBookingCancelled = false) =>
  call<{ success: boolean; idempotent: boolean }>('staff_cancel_order', {
    _order_id: orderId, _reason: reason, _courier_booking_cancelled: courierBookingCancelled,
  });

export const resolveCourierBooking = (attemptId: string, resolution: 'booked' | 'not_booked', consignmentId?: string, trackingCode?: string, note?: string) =>
  call<{ success: boolean }>('staff_resolve_courier_booking', {
    _attempt_id: attemptId, _resolution: resolution, _consignment_id: consignmentId || null,
    _tracking_code: trackingCode || null, _note: note || null,
  });

/** Courier function answer for a booking request (Phase 3C-A contract). */
export interface BookingResponse {
  success: boolean;
  outcome?: 'booked' | 'failed' | 'uncertain' | 'rejected';
  consignment_id?: string;
  tracking_code?: string | null;
  error?: string;
}

/** Booking never ships an order; only "booked" with a consignment ID counts as booked. */
export function bookingToast(r: BookingResponse): { title: string; description: string; destructive: boolean } {
  if (r.outcome === 'booked' && r.consignment_id) {
    return { title: 'Booked — waiting for pickup', description: `Consignment ${r.consignment_id}. The order becomes Shipped when the courier confirms pickup.`, destructive: false };
  }
  if (r.outcome === 'uncertain') {
    return { title: 'Courier result unclear', description: r.error || 'Check the courier panel, then resolve it under Booking issues. Do not book again.', destructive: true };
  }
  return { title: 'Booking not completed', description: r.error || 'The courier rejected the booking.', destructive: true };
}

/** Read-only access to Phase 3C-A history tables (not in generated types until promotion). */
// eslint-disable-next-line @typescript-eslint/no-explicit-any
export const lifecycleTable = (table: 'order_call_attempts' | 'courier_booking_attempts'): any => (supabase.from as unknown as (t: string) => unknown)(table);

/** Prepare for booking: staff mark a confirmed, unbooked order as packed (server validates state). */
export const markOrderPacked = (orderId: string) => call<{ success: boolean }>('staff_mark_order_packed', { _order_id: orderId });
