// Return signals read from Steadfast tracking text (trackings_by_invoice and tracking_update webhooks).
// No network, database client or Deno APIs here.
//
// Verified wording (Steadfast API, Nov 2026): when a returned parcel is put on the merchant's return
// list the tracking says "Consignment has been listed for reversed back." Hub messages such as
// "Consignment has been received at SYLHET WAREHOUSE." or "received without listing at ..." are NOT
// returns and must never match.
export type ReturnSignal = "expected" | "received";

const EXPECTED: RegExp[] = [
  /listed\s+for\s+revers(?:e|ed)\s+back/i,
  /added\s+to\s+(?:the\s+)?return\s+list/i,
  /out\s+for\s+return/i,
];

// Merchant (sender) confirmed the returned parcel. Each pattern needs merchant/sender/return-list
// wording next to "received/confirmed", so warehouse receipts never count.
const RECEIVED: RegExp[] = [
  /(?:merchant|sender)\s+(?:has\s+)?(?:received|confirmed|accepted)/i,
  /(?:received|confirmed|accepted)\s+by\s+(?:the\s+)?(?:merchant|sender)/i,
  /returned\s+to\s+(?:the\s+)?(?:merchant|sender)/i,
  /return\s+list\s+(?:has\s+been\s+)?(?:received|confirmed|completed)/i,
  /revers(?:e|ed)\s+back\s+(?:has\s+been\s+)?(?:received|confirmed|completed)/i,
];

/** Strongest return signal in one tracking text, or null. */
export function steadfastReturnSignal(text: unknown): ReturnSignal | null {
  const t = typeof text === "string" ? text : "";
  if (!t) return null;
  if (RECEIVED.some((r) => r.test(t))) return "received";
  if (EXPECTED.some((r) => r.test(t))) return "expected";
  return null;
}

/** Strongest signal across a parcel's tracking history ("received" beats "expected"). */
export function strongestReturnSignal(texts: unknown[]): ReturnSignal | null {
  let best: ReturnSignal | null = null;
  for (const t of texts) {
    const s = steadfastReturnSignal(t);
    if (s === "received") return s;
    if (s) best = s;
  }
  return best;
}

export interface ReturnCandidate { id: string; return_status: string | null }
export interface ReturnPassDeps {
  /** Tracking texts for the parcel, oldest first; null when the courier could not be read. */
  trackings(order: ReturnCandidate): Promise<string[] | null>;
  /** Hands a signal to the database (courier_return_signal); the database decides eligibility. */
  signal(orderId: string, signal: ReturnSignal, note: string): Promise<{ result: string }>;
}
export interface ReturnPassSummary { checked: number; expected: number; received: number; errors: number }

/**
 * Reads tracking history for returned/partial/cancelled parcels and applies the strongest return
 * signal. Unreadable parcels are skipped (next run retries); nothing is ever inferred from silence.
 */
export async function runReturnPass(candidates: ReturnCandidate[], deps: ReturnPassDeps, concurrency = 4): Promise<ReturnPassSummary> {
  const summary: ReturnPassSummary = { checked: 0, expected: 0, received: 0, errors: 0 };
  const one = async (o: ReturnCandidate) => {
    summary.checked++;
    try {
      const texts = await deps.trackings(o);
      if (!texts) { summary.errors++; return; }
      const sig = strongestReturnSignal(texts);
      if (!sig || (sig === "expected" && o.return_status === "expected")) return;
      const note = [...texts].reverse().find((t) => steadfastReturnSignal(t) === sig) ?? "";
      const r = await deps.signal(o.id, sig, note);
      if (r.result === "applied") summary[sig]++;
      else if (r.result === "failed") summary.errors++;
    } catch {
      summary.errors++;
    }
  };
  const width = Math.max(1, Math.floor(concurrency));
  for (let i = 0; i < candidates.length; i += width) await Promise.all(candidates.slice(i, i + width).map(one));
  return summary;
}
