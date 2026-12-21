// Offline replacement logic for the legacy viewer's substring status guesses/fabricated history.
// Still NOT imported by the production TrackingModal or any function entrypoint.
import { normalizeSteadfastHistory } from './steadfastHistory';

export type TrackingStatusKind = 'pending' | 'in_transit' | 'on_hold' | 'out_for_delivery'
  | 'delivered' | 'partial_delivered' | 'awaiting_approval' | 'return_expected' | 'unknown';

const STATUS: Record<string, TrackingStatusKind> = {
  in_review: 'pending', pending: 'pending', in_transit: 'in_transit', hold: 'on_hold',
  out_for_delivery: 'out_for_delivery', delivered: 'delivered', partial_delivered: 'partial_delivered',
  delivered_approval_pending: 'awaiting_approval', partial_delivered_approval_pending: 'awaiting_approval',
  cancelled_approval_pending: 'awaiting_approval', cancelled: 'return_expected',
};

export function trackingStatusKind(raw: unknown): TrackingStatusKind {
  if (typeof raw !== 'string') return 'unknown';
  const key = raw.trim().toLowerCase();
  return Object.prototype.hasOwnProperty.call(STATUS, key) ? STATUS[key] : 'unknown';
}

export function buildSteadfastTrackingView(rawStatus: unknown, historyBody: unknown, expectedConsignmentId: unknown) {
  const history = normalizeSteadfastHistory(historyBody, expectedConsignmentId);
  return {
    rawStatus: typeof rawStatus === 'string' ? rawStatus.trim() : null,
    statusKind: trackingStatusKind(rawStatus),
    // Current status read is not a courier scan: no synthetic "just now" timeline entry.
    currentStatusTimestamp: null,
    history,
    historyAvailable: history.result !== 'rejected' && history.events.length > 0,
    providerVerified: false,
  };
}