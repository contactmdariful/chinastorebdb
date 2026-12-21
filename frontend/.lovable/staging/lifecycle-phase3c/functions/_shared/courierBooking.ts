// Courier booking outcome rules shared by the courier Edge Function and tests. No network or Deno APIs.
// A booking is "booked" only when the provider returned a consignment ID. Anything that might have reached
// the provider without a clear answer is "uncertain" and is reconciled by staff, never blindly retried.
export type BookingState = "booked" | "failed" | "uncertain";
export const BOOKING_TIMEOUT_MS = 25_000;

export class BookingProviderError extends Error {
  constructor(message: string, readonly httpStatus: number | null, readonly stage: "preflight" | "request") {
    super(message);
    this.name = "BookingProviderError";
  }
}

// Phone numbers, long digit runs and credentials-looking tokens never reach stored summaries.
export function redactSummary(message: unknown): string {
  const text = typeof message === "string" ? message : message instanceof Error ? message.message : "Unknown error";
  return text
    .replace(/<[^>]*>/g, " ")
    .replace(/\+?\d[\d\s-]{8,}\d/g, "[redacted]")
    .replace(/(bearer|token|secret|key)[^\s,;]*\s*[:=]?\s*[^\s,;]+/gi, "$1 [redacted]")
    .replace(/\s+/g, " ")
    .trim()
    .slice(0, 300);
}

const DEFINITE_REJECTION = (s: number) => s >= 400 && s < 500 && ![408, 409, 425, 429].includes(s);

export function classifyBookingError(err: unknown): { state: Exclude<BookingState, "booked">; httpStatus: number | null; summary: string } {
  const summary = redactSummary(err);
  if (err instanceof BookingProviderError) {
    if (err.stage === "preflight") return { state: "failed", httpStatus: err.httpStatus, summary };
    if (err.httpStatus !== null && DEFINITE_REJECTION(err.httpStatus)) return { state: "failed", httpStatus: err.httpStatus, summary };
    return { state: "uncertain", httpStatus: err.httpStatus, summary };
  }
  // Timeouts, network errors, unreadable responses: the provider may have created the parcel.
  return { state: "uncertain", httpStatus: null, summary };
}

export interface ProviderBooking { consignment_id?: string | null; tracking_code?: string | null }

export function classifyBookingSuccess(result: ProviderBooking): { state: BookingState; consignmentId: string | null; trackingCode: string | null; summary: string | null } {
  const consignmentId = typeof result?.consignment_id === "string" && result.consignment_id.trim() ? result.consignment_id.trim().slice(0, 100) : null;
  const trackingCode = typeof result?.tracking_code === "string" && result.tracking_code.trim() ? result.tracking_code.trim().slice(0, 100) : null;
  if (!consignmentId) return { state: "uncertain", consignmentId: null, trackingCode, summary: "Provider accepted the request without a consignment ID" };
  return { state: "booked", consignmentId, trackingCode, summary: null };
}

export interface BeginResult {
  result: "started" | "already_booked" | "rejected";
  reason?: string;
  attempt_id?: string;
  consignment_id?: string | null;
  tracking_code?: string | null;
  total?: number;
  /** Courier COD = order total - confirmed advance paid, calculated in the database. */
  cod?: number | string;
}

export interface BookingDeps {
  begin(): Promise<BeginResult>;
  call(serverTotal: number | undefined): Promise<ProviderBooking>;
  finish(input: { attemptId: string; state: BookingState; consignmentId: string | null; trackingCode: string | null; httpStatus: number | null; summary: string | null }): Promise<{ result: string; reason?: string }>;
}

export type BookingOutcome =
  | { outcome: "booked"; consignmentId: string; trackingCode: string | null; idempotent: boolean }
  | { outcome: "failed" | "uncertain"; message: string }
  | { outcome: "rejected"; reason: string };

export async function runBooking(deps: BookingDeps): Promise<BookingOutcome> {
  const begun = await deps.begin();
  if (begun.result === "already_booked" && begun.consignment_id) {
    return { outcome: "booked", consignmentId: begun.consignment_id, trackingCode: begun.tracking_code ?? null, idempotent: true };
  }
  if (begun.result !== "started" || !begun.attempt_id) return { outcome: "rejected", reason: begun.reason || "rejected" };

  let state: BookingState; let consignmentId: string | null = null; let trackingCode: string | null = null;
  let httpStatus: number | null = null; let summary: string | null = null;
  const cod = typeof begun.cod === "number" ? begun.cod : Number(begun.cod);
  if (begun.cod === undefined || begun.cod === null || !Number.isFinite(cod) || cod < 0) {
    // Never fall back to a browser-sent amount: without a server COD nothing is sent to the courier.
    await deps.finish({ attemptId: begun.attempt_id, state: "failed", consignmentId: null, trackingCode: null, httpStatus: null, summary: "invalid_courier_cod" });
    return { outcome: "failed", message: "Courier COD could not be calculated for this order" };
  }
  try {
    const r = classifyBookingSuccess(await deps.call(cod));
    ({ state, consignmentId, trackingCode, summary } = r);
  } catch (err) {
    ({ state, httpStatus, summary } = classifyBookingError(err));
  }
  const fin = await deps.finish({ attemptId: begun.attempt_id, state, consignmentId, trackingCode, httpStatus, summary });
  if (fin.result !== "recorded") {
    // The provider answer could not be saved: treat as uncertain so staff reconcile instead of re-booking.
    return { outcome: "uncertain", message: "Courier answered but the result could not be saved. Check the courier panel and reconcile." };
  }
  if (state === "booked" && consignmentId) return { outcome: "booked", consignmentId, trackingCode, idempotent: false };
  if (state === "failed") return { outcome: "failed", message: summary || "Courier rejected the booking" };
  return { outcome: "uncertain", message: "Courier result unclear. Check the courier panel before booking again." };
}
