// Parcel-level tracking for admin monitoring: shipment stage, timeline, COD and rider fields.
// Pure module (no network/DB). Only fields a provider actually documents are read; nothing is inferred
// from free text, and missing values stay null ("Not Available") instead of being invented.
import type { CourierProvider } from "./courierStatus.ts";

export type ShipmentStage =
  | "waiting_for_pickup" | "courier_pending" | "in_transit" | "on_hold" | "assigned" | "out_for_delivery" | "awaiting_approval"
  | "delivery_failed" | "partial_delivered" | "delivered" | "return_expected" | "returning" | "at_warehouse"
  | "return_collected" | "unknown";

export const SHIPMENT_STAGES: readonly ShipmentStage[] = [
  "waiting_for_pickup", "courier_pending", "in_transit", "on_hold", "assigned", "out_for_delivery", "awaiting_approval",
  "delivery_failed", "partial_delivered", "delivered", "return_expected", "returning", "at_warehouse",
  "return_collected", "unknown",
];

// Stage per verified provider status. Pathao/RedX keep their Phase 3B meanings only; their rider/COD
// fields are not verified, so they never produce assigned/out_for_delivery here.
const STAGES: Record<CourierProvider, Record<string, ShipmentStage>> = {
  steadfast: {
    in_review: "waiting_for_pickup", pending: "courier_pending", in_transit: "in_transit", hold: "on_hold",
    delivered_approval_pending: "awaiting_approval", partial_delivered_approval_pending: "awaiting_approval",
    cancelled_approval_pending: "awaiting_approval", delivered: "delivered", partial_delivered: "partial_delivered",
    cancelled: "return_expected",
  },
  pathao: {
    Pending: "waiting_for_pickup", Picked: "in_transit", "In Transit": "in_transit", Hold: "on_hold",
    "Out for Delivery": "out_for_delivery", Delivered: "delivered", "Partial Delivery": "partial_delivered",
    "Return In Transit": "returning", Cancelled: "return_expected",
  },
  redx: {
    Pending: "waiting_for_pickup", Pickup: "in_transit", "In Transit": "in_transit", Delivered: "delivered",
    Return: "returning", "Return In Transit": "returning", Cancelled: "return_expected",
  },
};

export function shipmentStageFor(provider: CourierProvider, raw: unknown): ShipmentStage {
  const s = typeof raw === "string" ? raw.trim() : "";
  if (!s) return "unknown";
  const table = STAGES[provider];
  const key = Object.prototype.hasOwnProperty.call(table, s) ? s : Object.keys(table).find((k) => k.toLowerCase() === s.toLowerCase());
  return key ? table[key] : "unknown";
}

function text(v: unknown, max: number): string | null {
  if (typeof v !== "string" && typeof v !== "number") return null;
  const t = String(v).trim();
  return t ? t.slice(0, max) : null;
}
function money(v: unknown): number | null {
  if (v === null || v === undefined || v === "") return null;
  const n = typeof v === "number" ? v : Number(String(v).trim());
  return Number.isFinite(n) && n >= 0 && n < 10_000_000 ? Math.round(n * 100) / 100 : null;
}
function time(v: unknown): string | null {
  const t = text(v, 64);
  if (!t) return null;
  const d = new Date(t.includes("T") || t.endsWith("Z") ? t : t.replace(" ", "T") + "+06:00");
  return Number.isNaN(d.getTime()) ? null : d.toISOString();
}

export interface TrackingUpdate {
  consignmentId: string | null;
  rawStatus: string | null;      // null for message-only tracking updates
  stage: ShipmentStage | null;   // null = do not change the stage
  message: string | null;
  location: string | null;
  codAmount: number | null;
  providerEventAt: string | null; // provider timestamp only; never the local clock
  riderName: string | null;
  riderPhone: string | null;
  riderNote: string | null;
}

// Existing Steadfast integration / community candidate: notification_type "delivery_status" carries consignment_id, status,
// cod_amount, tracking_message, updated_at; "tracking_update" carries consignment_id, tracking_message,
// updated_at. Official account payload/auth semantics still require verification. Rider/location stay null.
export function trackingFromWebhook(provider: CourierProvider, body: Record<string, unknown>): TrackingUpdate {
  const empty: TrackingUpdate = { consignmentId: null, rawStatus: null, stage: null, message: null, location: null, codAmount: null, providerEventAt: null, riderName: null, riderPhone: null, riderNote: null };
  if (provider === "steadfast") {
    const raw = text(body.status ?? body.delivery_status, 100);
    return {
      ...empty,
      consignmentId: text(body.consignment_id ?? body.cn_id, 100),
      rawStatus: raw,
      stage: raw ? shipmentStageFor(provider, raw) : null,
      message: text(body.tracking_message, 500),
      codAmount: money(body.cod_amount),
      providerEventAt: time(body.updated_at),
    };
  }
  // Pathao / RedX: status only (Phase 3B parsers); amounts are not verified as the courier collection.
  const parcel = (provider === "redx" ? (body.parcel ?? body) : body) as Record<string, unknown>;
  const raw = provider === "pathao"
    ? text(body.status || body.delivery_status, 100)
    : text(parcel.status || body.status || parcel.parcel_status, 100);
  const cid = provider === "pathao"
    ? text(body.consignment_id || body.order_id, 100)
    : text(parcel.tracking_id || parcel.parcel_id || body.tracking_id, 100);
  return { ...empty, consignmentId: cid, rawStatus: raw, stage: raw ? shipmentStageFor(provider, raw) : null, providerEventAt: time(parcel.updated_at) };
}

// Polling: Steadfast status_by_cid returns delivery_status only, so polling refreshes status/stage and
// last-sync time; existing webhook candidates may carry COD/messages, not verified collected-COD proof.
export function trackingFromPoll(provider: CourierProvider, consignmentId: string, raw: string): TrackingUpdate {
  return { consignmentId, rawStatus: raw, stage: shipmentStageFor(provider, raw), message: null, location: null, codAmount: null, providerEventAt: null, riderName: null, riderPhone: null, riderNote: null };
}

export function trackingRpcArgs(provider: CourierProvider, orderId: string | null, source: "webhook" | "polling" | "manual", u: TrackingUpdate) {
  return {
    _provider: provider, _consignment_id: u.consignmentId, _order_id: orderId, _source: source,
    _raw_status: u.rawStatus, _stage: u.stage, _message: u.message, _location: u.location, _cod_amount: u.codAmount,
    _provider_event_at: u.providerEventAt, _rider_name: u.riderName, _rider_phone: u.riderPhone, _rider_note: u.riderNote,
  };
}

// Recording tracking never changes order status, payment, stock or notifications; failures are isolated.
export async function recordTracking(
  rpc: (fn: string, args: Record<string, unknown>) => PromiseLike<{ data: unknown; error: unknown }>,
  provider: CourierProvider, orderId: string | null, source: "webhook" | "polling" | "manual", u: TrackingUpdate,
): Promise<string> {
  if (!u.consignmentId) return "skipped";
  try {
    const { data, error } = await rpc("record_courier_tracking", trackingRpcArgs(provider, orderId, source, u));
    if (error) return "failed";
    return String((data as { result?: string } | null)?.result ?? "failed");
  } catch {
    return "failed";
  }
}
