/** Operational work queues for the Orders workspace, derived from status + stage columns. */
import { lifecycleStage } from '@/lib/orderStage';
import { LIFECYCLE_3C_ENABLED } from '@/lib/lifecycleFeature';
import type { CourierListStage } from '@/lib/courierListStage';

export interface StageOrder {
  status: string;
  packing_status?: string | null;
  booking_status?: string | null;
  return_status?: string | null;
  consignment_id?: string | null;
  call_status?: string | null;
  follow_up_at?: string | null;
  courier_stage?: CourierListStage;
  /** Courier left a note on the parcel (courier evidence). */
  courier_note?: boolean;
  /** Status became Delivered today (Dhaka day), from the order history. */
  delivered_today?: boolean;
}

const stage = (o: StageOrder) => lifecycleStage(o);
const packed = (o: StageOrder) => o.packing_status === 'packed';

/**
 * Work queues are views over the stored status plus work-stage columns; they never change an order's
 * status. With the Phase 3C-A packing step, To pack and To book are disjoint (packed moves an order on).
 */
export interface WorkStage {
  key: string;
  label: string;
  hint: string;
  match: (o: StageOrder) => boolean;
  /** Exception queues: shown only while they hold orders. */
  optional?: boolean;
}

/** Queues that need someone to look at the parcel (the dashboard's Courier alerts card counts these plus courier notes). */
export const COURIER_ALERT_STAGES = ['booking_issues', 'delivery_pending', 'returning', 'courier_unknown'];

export function workStages(packingStep: boolean): WorkStage[] {
  const all: (WorkStage & { packingOnly?: boolean })[] = [
  { key: 'all', label: 'All', hint: 'Every active order', match: (_o: StageOrder) => true },
  { key: 'new', label: 'New', hint: 'Pending, not yet in follow-up', match: (o: StageOrder) => stage(o) === 'pending' || stage(o) === 'calling' },
  { key: 'follow_up', label: 'Follow-up', hint: 'Pending orders waiting for another call', match: (o: StageOrder) => stage(o) === 'waiting_for_call' || stage(o) === 'needs_decision' },
  // Without the packing step "to pack" and "to book" were the same orders; one "Ready to ship" queue then.
  { key: 'to_pack', label: 'To pack', hint: 'Confirmed, not packed, not booked', match: (o: StageOrder) => stage(o) === 'confirmed' && !packed(o), packingOnly: true },
  { key: 'to_book', label: packingStep ? 'To book' : 'Ready to ship', hint: packingStep ? 'Confirmed and packed, not booked' : 'Confirmed, courier not booked yet', match: (o: StageOrder) => stage(o) === 'confirmed' && (!packingStep || packed(o)) },
  { key: 'booking_issues', label: 'Booking issues', hint: 'Booking in progress, failed or unclear', match: (o: StageOrder) => ['booking', 'booking_failed', 'booking_uncertain'].includes(stage(o)), optional: true },
  { key: 'awaiting_pickup', label: 'Waiting for Pickup', hint: 'Courier review / waiting for pickup', match: (o: StageOrder) => stage(o) === 'waiting_for_pickup' || (o.status === 'shipped' && o.courier_stage === 'awaiting_pickup') },
  { key: 'in_transit', label: 'In Transit', hint: 'Saved courier progress confirms transit', match: (o: StageOrder) => o.status === 'shipped' && o.courier_stage === 'in_transit' },
  { key: 'delivery_pending', label: 'Delivery Pending', hint: 'Courier delivery awaits approval', match: (o: StageOrder) => o.status === 'shipped' && o.courier_stage === 'delivery_pending' },
  { key: 'returning', label: 'Returning', hint: 'Courier return is in progress; not warehouse receipt', match: (o: StageOrder) => o.status === 'shipped' && o.courier_stage === 'returning' },
  { key: 'courier_unknown', label: 'Courier update missing', hint: 'Shipped, but no current courier update could be read', match: (o: StageOrder) => o.status === 'shipped' && (!o.courier_stage || o.courier_stage === 'unknown'), optional: true },
  { key: 'courier_alerts', label: 'Courier alerts', hint: 'Booking issues, delivery waiting for approval, returning, no courier update, or a courier note', match: (o: StageOrder) => !!o.courier_note || COURIER_ALERT_STAGES.some((k) => all.find((s) => s.key === k)?.match(o)), optional: true },
  { key: 'delivered_today', label: 'Delivered today', hint: 'Orders that became Delivered today', match: (o: StageOrder) => !!o.delivered_today, optional: true },
  { key: 'delivered', label: 'Delivered', hint: 'Status Delivered', match: (o: StageOrder) => o.status === 'delivered' },
  { key: 'partial', label: 'Partial delivered', hint: 'Status Partial Delivered', match: (o: StageOrder) => o.status === 'partial_delivered' },
  { key: 'to_inspect', label: 'Returns', hint: 'Returned and partly delivered parcels not yet received back into stock (use Return Received)', match: (o: StageOrder) => (o.status === 'returned' || o.status === 'partial_delivered') && o.return_status !== 'inspected' },
  { key: 'cancelled', label: 'Cancelled', hint: 'Status Cancelled', match: (o: StageOrder) => o.status === 'cancelled' },
  ];
  return all.filter((s) => packingStep || !s.packingOnly).map(({ packingOnly: _p, ...s }) => s);
}

export const WORK_STAGES = workStages(LIFECYCLE_3C_ENABLED);
