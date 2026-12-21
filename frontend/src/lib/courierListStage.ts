import { courierStatusKind } from '@/lib/courierTrackingDisplay';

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

/** Current-consignment evidence with provider-specific merchant status meanings. */
export function courierListDisplay(e: ShipmentEvidence): CourierListDisplay {
  const bound = !!e.consignment_id && e.binding?.new_value === e.consignment_id;
  const bookedAt = bound && e.binding && instant(e.binding.created_at) !== null ? e.binding.created_at : null;
  const since = bookedAt ? instant(bookedAt) : null;
  const valid = (v: SavedObservation | null) => !!v && since !== null && e.provider === v.provider
    && !['stale', 'failed'].includes(v.result) && (instant(v.created_at) ?? -Infinity) > since;
  const latest = valid(e.latest) ? e.latest : null;
  const progress = valid(e.progress) ? e.progress : null;
  const key = latest ? courierStatusKind(latest.raw_status) : null;
  const isTransit = (v: SavedObservation | null) => !!v && (
    ['picked', 'pickup', 'in_transit', 'out_for_delivery', 'hold'].includes(courierStatusKind(v.raw_status))
    || (v.provider === 'steadfast' && courierStatusKind(v.raw_status) === 'pending')
  );
  let stage: CourierListStage = 'unknown';
  if (key === 'return_in_transit' || key === 'cancelled_approval_pending') stage = 'returning';
  else if (key === 'delivered_approval_pending' || key === 'partial_delivered_approval_pending') stage = 'delivery_pending';
  else if (isTransit(latest) || isTransit(progress)) stage = 'in_transit';
  else if (latest?.provider === 'steadfast' && key === 'in_review') stage = 'awaiting_pickup';
  const message = e.message;
  const note = message && since !== null && message.consignment_id === e.consignment_id && message.provider === e.provider
    && (instant(message.received_at) ?? -Infinity) > since ? message.message : null;
  return { stage, bookedAt, updatedAt: latest?.created_at ?? null, rawStatus: latest?.raw_status ?? null, note };
}

export const COURIER_LIST_LABELS: Record<CourierListStage, string> = {
  awaiting_pickup: 'Waiting for Pickup', in_transit: 'In Transit', delivery_pending: 'Delivery Pending Approval',
  returning: 'Returning', unknown: 'Courier Update Unavailable',
};