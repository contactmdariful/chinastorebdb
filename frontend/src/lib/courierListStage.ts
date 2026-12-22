import { statusKey } from '@/lib/courierTrackingDisplay';

export type CourierListStage = 'awaiting_pickup' | 'in_transit' | 'delivery_pending' | 'returning' | 'unknown';
export interface SavedObservation { provider: string; raw_status: string; created_at: string; result: string }
export interface ShipmentEvidence {
  consignment_id: string | null;
  provider: string | null;
  binding: { new_value: string | null; created_at: string } | null;
  latest: SavedObservation | null;
  progress: SavedObservation | null;
  message: { consignment_id: string | null; provider: string; message: string; received_at: string } | null;
}
export interface CourierListDisplay {
  stage: CourierListStage;
  bookedAt: string | null;
  updatedAt: string | null;
  rawStatus: string | null;
  note: string | null;
}
const instant = (value: string) => Number.isFinite(Date.parse(value)) ? Date.parse(value) : null;

// Every courier's own status names (webhook events and tracking answers), as `statusKey` writes them.
const WAITING = new Set(['created', 'order_created', 'pending', 'in_review', 'initiated', 'pickup_pending', 'pickup_requested',
  'assigned_for_pickup', 'pickup_assigned', 'pickup_failed']);
const TRANSIT = new Set(['picked', 'picked_up', 'pickup', 'at_the_sorting_hub', 'in_transit', 'intransit', 'received_at_last_mile_hub',
  'assigned_for_delivery', 'out_for_delivery', 'hold', 'on_hold', 'delivery_failed', 'delivery_on_hold', 'delivery_rescheduled',
  'ready_for_delivery', 'delivery_in_progress', 'agent_hold', 'agent_area_change', 'on_the_way_to_central_warehouse',
  'at_central_warehouse', 'in_source_branch', 'in_destination_branch', 'on_the_way_to_delivery']);
const RETURNING = new Set(['return', 'returned', 'paid_return', 'return_id_created', 'return_in_transit', 'return_transit',
  'agent_returning', 'returned_at_sorting', 'returned_to_origin_branch', 'exchange', 'exchanged', 'cancelled_approval_pending']);
const APPROVAL = new Set(['delivered_approval_pending', 'partial_delivered_approval_pending']);

/** Current-consignment evidence with provider-specific merchant status meanings. */
export function courierListDisplay(e: ShipmentEvidence): CourierListDisplay {
  const bound = !!e.consignment_id && e.binding?.new_value === e.consignment_id;
  const bookedAt = bound && e.binding && instant(e.binding.created_at) !== null ? e.binding.created_at : null;
  const since = bookedAt ? instant(bookedAt) : null;
  const valid = (v: SavedObservation | null) => !!v && since !== null && e.provider === v.provider
    && !['stale', 'failed'].includes(v.result) && (instant(v.created_at) ?? -Infinity) > since;
  const latest = valid(e.latest) ? e.latest : null;
  const progress = valid(e.progress) ? e.progress : null;
  const key = latest ? statusKey(latest.raw_status) : null;
  // Steadfast says "pending" for a parcel already with them; for the others it is still waiting.
  const isTransit = (v: SavedObservation | null) => !!v && (
    TRANSIT.has(statusKey(v.raw_status)) || (v.provider === 'steadfast' && statusKey(v.raw_status) === 'pending')
  );
  let stage: CourierListStage = 'unknown';
  if (key && RETURNING.has(key)) stage = 'returning';
  else if (key && APPROVAL.has(key)) stage = 'delivery_pending';
  else if (isTransit(latest) || isTransit(progress)) stage = 'in_transit';
  // Booked and nothing heard yet, or a status from before the pickup.
  else if (bookedAt && (!key || WAITING.has(key))) stage = 'awaiting_pickup';
  const message = e.message;
  const note = message && since !== null && message.consignment_id === e.consignment_id && message.provider === e.provider
    && (instant(message.received_at) ?? -Infinity) > since ? message.message : null;
  return { stage, bookedAt, updatedAt: latest?.created_at ?? null, rawStatus: latest?.raw_status ?? null, note };
}

export const COURIER_LIST_LABELS: Record<CourierListStage, string> = {
  awaiting_pickup: 'Waiting for Pickup', in_transit: 'In Transit', delivery_pending: 'Delivery Pending Approval',
  returning: 'Returning', unknown: 'Courier Update Unavailable',
};