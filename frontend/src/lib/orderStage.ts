/**
 * Operational lifecycle stage shown to staff. Derived from the stored order status plus the
 * call/booking columns, so Calling / Waiting for Call never replace Pending and Waiting for Pickup
 * never replaces Confirmed (keeps sales, Meta and SMS rules on the real status).
 */
export interface LifecycleOrder {
  status: string;
  call_status?: string | null;
  follow_up_at?: string | null;
  booking_status?: string | null;
  consignment_id?: string | null;
}

export type LifecycleStageKey =
  | 'pending' | 'calling' | 'waiting_for_call' | 'needs_decision'
  | 'confirmed' | 'booking' | 'booking_failed' | 'booking_uncertain' | 'waiting_for_pickup'
  | 'shipped' | 'partial_delivered' | 'delivered' | 'returned' | 'cancelled' | 'abandoned' | 'other';

const LABELS: Record<LifecycleStageKey, string> = {
  pending: 'Pending', calling: 'Calling', waiting_for_call: 'Waiting for Call', needs_decision: 'Needs Decision',
  confirmed: 'Confirmed', booking: 'Booking…', booking_failed: 'Booking Failed', booking_uncertain: 'Booking Unclear',
  waiting_for_pickup: 'Waiting for Pickup', shipped: 'Shipped', partial_delivered: 'Partial Delivered',
  delivered: 'Delivered', returned: 'Returned', cancelled: 'Cancelled', abandoned: 'Incomplete', other: 'Other',
};

export function lifecycleStage(o: LifecycleOrder): LifecycleStageKey {
  switch (o.status) {
    case 'pending':
      if (o.call_status === 'calling') return 'calling';
      if (o.call_status === 'waiting_for_call') return 'waiting_for_call';
      // Legacy third-call decisions remain follow-ups; staff may keep retrying indefinitely.
      if (o.call_status === 'needs_decision') return 'waiting_for_call';
      return 'pending';
    case 'confirmed':
      if (o.booking_status === 'booking') return 'booking';
      if (o.booking_status === 'uncertain') return 'booking_uncertain';
      if (o.booking_status === 'failed') return 'booking_failed';
      if (o.booking_status === 'booked' || o.consignment_id) return 'waiting_for_pickup';
      return 'confirmed';
    case 'shipped': case 'partial_delivered': case 'delivered': case 'returned': case 'cancelled': case 'abandoned':
      return o.status;
    default:
      return 'other';
  }
}

export const lifecycleLabel = (o: LifecycleOrder) => LABELS[lifecycleStage(o)];

/** A follow-up is due once its scheduled time has passed; "needs decision" is always actionable. */
export function isFollowUpDue(o: LifecycleOrder, now: Date = new Date()): boolean {
  const s = lifecycleStage(o);
  if (s === 'needs_decision') return true;
  if (s !== 'waiting_for_call') return false;
  return !o.follow_up_at || new Date(o.follow_up_at).getTime() <= now.getTime();
}

export const CALL_OUTCOMES = [
  { value: 'confirmed', label: 'Confirmed by customer' },
  { value: 'no_answer', label: 'No answer' },
  { value: 'busy', label: 'Busy' },
  { value: 'switched_off', label: 'Phone off' },
  { value: 'call_back', label: 'Asked to call back' },
  { value: 'declined', label: 'Customer declined (cancel)' },
  { value: 'wrong_number', label: 'Wrong number (cancel)' },
] as const;
export type CallOutcome = (typeof CALL_OUTCOMES)[number]['value'];
export const outcomeCancels = (o: string) => o === 'declined' || o === 'wrong_number';
