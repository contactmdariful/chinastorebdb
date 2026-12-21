import { supabase } from '@/integrations/supabase/client';
import type { RiderHistoryEvent } from '@/lib/riderAssignmentHistory';

// Phase 3C-A Extended: labels and staff actions for parcel monitoring. Values the courier did not
// send are shown as "Not available"; nothing here is inferred or invented.
export const SHIPMENT_STAGE_LABELS: Record<string, string> = {
  waiting_for_pickup: 'Waiting for Pickup', courier_pending: 'Courier Pending — pickup not verified', in_transit: 'In Transit', on_hold: 'On Hold', assigned: 'Rider Assigned',
  out_for_delivery: 'Out for Delivery', awaiting_approval: 'Awaiting Courier Approval', delivery_failed: 'Delivery Failed',
  partial_delivered: 'Partial Delivered', delivered: 'Delivered', return_expected: 'Return Expected', returning: 'Returning',
  at_warehouse: 'Return Awaiting Confirmation', return_collected: 'Return Collected', unknown: 'Unknown courier status',
};
export const stageLabel = (s: string | null | undefined) => (s && SHIPMENT_STAGE_LABELS[s]) || 'Not available';
export const SOURCE_LABELS: Record<string, string> = { webhook: 'Courier webhook', polling: 'Auto sync', manual: 'Staff', booking: 'Booking', statement: 'Statement', staff: 'Staff' };
export const notAvailable = (v: unknown) => (v === null || v === undefined || v === '' ? 'Not available' : String(v));

export interface Parcel {
  id: string; order_id: string; provider: string; consignment_id: string; tracking_code: string | null; is_primary: boolean;
  shipment_stage: string; provider_status: string | null; booked_cod_amount: number | null; current_cod_amount: number | null;
  rider_name: string | null; rider_phone: string | null; rider_note: string | null; rider_assigned_at: string | null;
  return_state: string; return_received_at: string | null; return_receipt_reason: string | null;
  delivered_items: Record<string, number> | null; returned_items: Record<string, number> | null;
  last_event_at: string | null; last_synced_at: string | null; last_sync_error: string | null; last_sync_error_at: string | null;
}
export interface TrackingEvent extends RiderHistoryEvent { provider_status: string | null; stage: string | null; message: string | null; location: string | null; cod_amount: number | null; applied: boolean }
export interface CodChange { id: string; parcel_id: string; previous_amount: number | null; new_amount: number; source: string; provider_event_at: string | null; needs_review: boolean; acknowledged_at: string | null; recorded_at: string }

export interface CodBreakdown { order_total: number | null; advance_paid: number | null; courier_cod: number | null; advance_source: string; valid: boolean }
export interface AdvancePaymentRecord { amount: unknown; status: unknown; transaction_id?: string | null; id: string }

/**
 * Mirror of public.courier_cod_breakdown: Courier COD = order total - confirmed advance paid.
 * Completed gateway payments and staff-verified manual advances count once per transaction; with no record, the order advance counts only when
 * its status is 'paid'. Result is clamped to 0..total; an invalid total gives null (cannot be booked).
 */
export function computeCourierCod(total: unknown, payments: AdvancePaymentRecord[], orderAdvance?: { status: unknown; amount: unknown }): { advancePaid: number; courierCod: number } | null {
  const t = Number(total);
  if (total === null || total === undefined || total === '' || !Number.isFinite(t) || t < 0) return null;
  const byTxn = new Map<string, number>();
  for (const p of payments) {
    const a = Number(p.amount);
    if (!['completed', 'paid', 'verified'].includes(String(p.status).toLowerCase()) || !Number.isFinite(a) || a <= 0) continue;
    const key = (p.transaction_id ?? '').trim() || p.id;
    byTxn.set(key, Math.max(byTxn.get(key) ?? 0, a));
  }
  let paid = [...byTxn.values()].reduce((s, v) => s + v, 0);
  if (byTxn.size === 0) {
    const a = Number(orderAdvance?.amount);
    paid = orderAdvance?.status === 'paid' && Number.isFinite(a) && a > 0 ? a : 0;
  }
  paid = Math.min(paid, t);
  return { advancePaid: Math.round(paid * 100) / 100, courierCod: Math.round((t - paid) * 100) / 100 };
}
export const fetchCodBreakdown = (orderId: string) => call<CodBreakdown | null>('courier_cod_breakdown', { _order_id: orderId });

/** Courier COD differs from the expected courier COD (total - confirmed advance): shown for review, never written back. */
export function codDiscrepancy(orderTotal: number, parcels: Pick<Parcel, 'current_cod_amount'>[]): number | null {
  const known = parcels.map((p) => p.current_cod_amount).filter((v): v is number => typeof v === 'number');
  if (known.length === 0) return null;
  const sum = Math.round(known.reduce((a, b) => a + Number(b), 0) * 100) / 100;
  return sum === Math.round(orderTotal * 100) / 100 ? null : Math.round((sum - orderTotal) * 100) / 100;
}

/** Only parcels the courier/warehouse flow says are coming back can be confirmed as received. */
export const canConfirmReturn = (p: Pick<Parcel, 'return_state'>) => p.return_state === 'expected' || p.return_state === 'awaiting_confirmation';

/** Timeline newest first by provider time when present, otherwise by when Zabely received it. */
export function sortTimeline<T extends Pick<TrackingEvent, 'provider_event_at' | 'received_at'>>(events: T[]): T[] {
  return [...events].sort((a, b) => (b.provider_event_at ?? b.received_at).localeCompare(a.provider_event_at ?? a.received_at));
}

type Rpc = (fn: string, args: Record<string, unknown>) => Promise<{ data: unknown; error: { message: string } | null }>;
const rpc = supabase.rpc.bind(supabase) as unknown as Rpc;
async function call<T>(fn: string, args: Record<string, unknown>): Promise<T> {
  const { data, error } = await rpc(fn, args);
  if (error) throw new Error(error.message);
  return data as T;
}
export const confirmReturnReceived = (parcelId: string, reason: string) =>
  call<{ success: boolean; status?: string }>('staff_confirm_return_received', { _parcel_id: parcelId, _reason: reason });
export const acknowledgeCodChange = (changeId: string) => call<{ success: boolean }>('staff_acknowledge_cod_change', { _change_id: changeId });
export const linkAdditionalParcel = (orderId: string, provider: string, consignmentId: string, trackingCode: string, cod: number | null, note: string) =>
  call<{ success: boolean }>('staff_link_additional_parcel', { _order_id: orderId, _provider: provider, _consignment_id: consignmentId, _tracking_code: trackingCode || null, _cod_amount: cod, _note: note });
/** Safe read-only refresh: status lookups only, never a booking, cancellation or message. */
export const refreshTracking = async (orderId: string) => {
  const { data, error } = await supabase.functions.invoke('sync-courier-status', { body: { order_ids: [orderId] } });
  // A rejected or overloaded request (e.g. HTTP 546) must surface as a failure, never "refreshed".
  if (error) {
    const status = (error as { context?: { status?: number } }).context?.status;
    throw new Error(status === 546 ? 'The courier check ran out of server capacity. Try again in a minute.' : error.message);
  }
  if ((data as { errors?: unknown[] } | null)?.errors?.length) throw new Error('The courier did not return a usable status. Try again later.');
  return data;
};

// Tables are not in the generated types until the migration is promoted.
// eslint-disable-next-line @typescript-eslint/no-explicit-any
export const opsTable = (name: 'courier_parcels' | 'courier_tracking_events' | 'courier_cod_changes'): any =>
  (supabase.from as unknown as (n: string) => unknown)(name);
