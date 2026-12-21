// Shared courier status rules for webhook and polling. No network, database client or Deno APIs here.
// Only statuses already handled by the existing integration are listed; anything else is "unknown".
export type CourierProvider = "pathao" | "steadfast" | "redx";
export type CourierOutcome =
  | "final_delivered" | "provisional" | "intermediate" | "cancelled" | "partial" | "returned" | "unknown";
export type CourierTarget = "shipped" | "delivered" | "partial_delivered" | "returned" | "cancelled" | null;
export type ApplyResultKind = "applied" | "ignored" | "stale" | "duplicate" | "failed";

interface Rule { outcome: CourierOutcome; target: CourierTarget }
const transit: Rule = { outcome: "intermediate", target: "shipped" };
const waiting: Rule = { outcome: "intermediate", target: null };
const delivered: Rule = { outcome: "final_delivered", target: "delivered" };
const partial: Rule = { outcome: "partial", target: "partial_delivered" };
const provisional: Rule = { outcome: "provisional", target: null };
const returned: Rule = { outcome: "returned", target: "returned" };
const cancelled: Rule = { outcome: "cancelled", target: "cancelled" };
const unknown: Rule = { outcome: "unknown", target: null };

const RULES: Record<CourierProvider, Record<string, Rule>> = {
  pathao: {
    Pending: waiting, Picked: transit, "In Transit": transit, "Out for Delivery": transit, Hold: transit,
    Delivered: delivered, "Partial Delivery": partial,
    "Return In Transit": provisional, Returned: returned, "Returned to Merchant": returned,
    Cancelled: cancelled,
  },
  steadfast: {
    pending: waiting, in_review: waiting, hold: transit, in_transit: transit,
    delivered, delivered_approval_pending: provisional,
    partial_delivered: partial, partial_delivered_approval_pending: provisional,
    cancelled, cancelled_approval_pending: provisional,
    unknown, unknown_approval_pending: unknown,
  },
  redx: {
    Pending: waiting, Pickup: transit, "In Transit": transit,
    Delivered: delivered,
    // Existing integration names these without documenting final merchant receipt: keep provisional.
    Return: provisional, "Return In Transit": provisional,
    Cancelled: cancelled,
  },
};

export interface CourierClassification {
  provider: CourierProvider;
  rawStatus: string;
  knownStatus: string | null;
  outcome: CourierOutcome;
  target: CourierTarget;
}

export function isCourierProvider(value: unknown): value is CourierProvider {
  return value === "pathao" || value === "steadfast" || value === "redx";
}

export function isKnownCourierStatus(provider: unknown, raw: unknown): boolean {
  return isCourierProvider(provider) && typeof raw === "string" && Object.prototype.hasOwnProperty.call(RULES[provider], raw);
}

export function classifyCourierStatus(provider: CourierProvider, raw: unknown): CourierClassification {
  const rawStatus = typeof raw === "string" ? raw.trim().slice(0, 100) : "";
  const rules = RULES[provider];
  const key = Object.prototype.hasOwnProperty.call(rules, rawStatus)
    ? rawStatus
    : Object.keys(rules).find((k) => k.toLowerCase() === rawStatus.toLowerCase()) ?? null;
  const rule = key ? rules[key] : unknown;
  return { provider, rawStatus: rawStatus || "missing", knownStatus: key, outcome: rule.outcome, target: rule.target };
}

export interface ApplyInput {
  order_id: string;
  provider: CourierProvider;
  source: "webhook" | "polling";
  raw_status: string;
  outcome: CourierOutcome;
  target: CourierTarget;
  expected_status: string;
  expected_version: string;
  lease_token?: string | null;
}
export interface ApplyResult { result: ApplyResultKind; reason?: string | null; previous_status?: string; status?: string }
export interface Snapshot { status: string; status_version: string }

export function applyInput(orderId: string, c: CourierClassification, source: "webhook" | "polling", snap: Snapshot, lease?: string | null): ApplyInput {
  return {
    order_id: orderId, provider: c.provider, source, raw_status: c.rawStatus, outcome: c.outcome, target: c.target,
    expected_status: snap.status, expected_version: snap.status_version, lease_token: lease ?? null,
  };
}

// Webhook path: no external request happens between snapshot and apply, so one fresh re-read after a
// concurrent change is safe; the database rules then decide again (terminal/manual states are kept).
export async function applyWebhookClassification(
  deps: { snapshot(orderId: string): Promise<Snapshot | null>; apply(input: ApplyInput): Promise<ApplyResult> },
  orderId: string,
  c: CourierClassification,
): Promise<ApplyResult> {
  let last: ApplyResult = { result: "failed", reason: "snapshot_unavailable" };
  for (let attempt = 0; attempt < 2; attempt++) {
    const snap = await deps.snapshot(orderId);
    if (!snap) return { result: "failed", reason: "snapshot_unavailable" };
    last = await deps.apply(applyInput(orderId, c, "webhook", snap));
    if (last.result !== "stale") return last;
  }
  return last;
}

// ---------- Polling ----------
export interface PollOrder {
  id: string; order_number: string | null; status: string; courier_id: string;
  consignment_id: string; tracking_code: string | null; status_version: string; lease_token: string;
}
export type LookupResult =
  | { kind: "ok"; raw: string }
  | { kind: "http"; status: number }
  | { kind: "timeout" }
  | { kind: "network" }
  | { kind: "config" };
export interface PollDeps {
  claim(limit: number): Promise<PollOrder[]>;
  courierFor(order: PollOrder): { code: string; active: boolean } | null;
  lookup(code: CourierProvider, order: PollOrder, signal: AbortSignal): Promise<LookupResult>;
  apply(input: ApplyInput): Promise<ApplyResult>;
  release(order: PollOrder): Promise<void>;
  notify(orderId: string, status: string): Promise<void>;
  sleep(ms: number): Promise<void>;
  /** Clock for the run's time budget; defaults to Date.now. */
  now?(): number;
}
export interface PollOptions { maxOrders: number; batchSize: number; timeoutMs: number; pauseMs: number; retryDelayMs: number; budgetMs: number; concurrency: number }
// budgetMs keeps one run well inside the Edge Function wall-clock limit (~150 s). Runs that hit that
// limit were killed with HTTP 546 while holding order row locks, which stalled the whole database.
export const DEFAULT_POLL_OPTIONS: PollOptions = { maxOrders: 500, batchSize: 25, timeoutMs: 10_000, pauseMs: 200, retryDelayMs: 1_000, budgetMs: 90_000, concurrency: 4 };
// concurrency: courier lookups that run at once. Each lookup waits seconds on the courier's API while
// the database work per order is ~20 ms, so checking 4 parcels together cut a manual sync of 10
// parcels from minutes to seconds without adding database pressure (still one claim per batch).

// A read can be retried once only after an explicit transient provider answer; timeouts and network
// failures are ambiguous and wait for the next scheduled run instead of an immediate blind retry.
const RETRYABLE_HTTP = new Set([429, 502, 503, 504]);

export async function lookupWithPolicy(deps: PollDeps, code: CourierProvider, order: PollOrder, opts: PollOptions): Promise<LookupResult> {
  for (let attempt = 0; attempt < 2; attempt++) {
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), opts.timeoutMs);
    let result: LookupResult;
    try {
      result = await deps.lookup(code, order, controller.signal);
    } catch {
      result = controller.signal.aborted ? { kind: "timeout" } : { kind: "network" };
    } finally {
      clearTimeout(timer);
    }
    if (result.kind === "http" && RETRYABLE_HTTP.has(result.status) && attempt === 0) {
      await deps.sleep(opts.retryDelayMs);
      continue;
    }
    return result;
  }
  return { kind: "network" };
}

export interface PollSummary {
  checked: number; updated: number; skipped: number; ignored: number; stale: number; duplicate: number;
  errors: Array<{ order_id: string; order_number?: string | null; error: string }>;
  updates: Array<{ order_id: string; order_number: string | null; from: string; to: string }>;
  /** Set when the run ended early: "time_budget" (remaining orders wait for the next run). */
  stopped?: string;
}

export async function runCourierPoll(deps: PollDeps, options: Partial<PollOptions> = {}): Promise<PollSummary> {
  const opts = { ...DEFAULT_POLL_OPTIONS, ...options };
  const summary: PollSummary = { checked: 0, updated: 0, skipped: 0, ignored: 0, stale: 0, duplicate: 0, errors: [], updates: [] };
  const now = deps.now ?? Date.now;
  const started = now();
  const overBudget = () => now() - started >= opts.budgetMs;
  // Every database decision releases the lease, so the same unchanged order is claimable again at once.
  // Without this guard one run re-checked the same few orders until it hit maxOrders or was killed.
  const seen = new Set<string>();
  const releaseQuietly = async (order: PollOrder) => { try { await deps.release(order); } catch { /* lease expires on its own */ } };
  while (summary.checked < opts.maxOrders) {
    if (overBudget()) { summary.stopped = "time_budget"; break; }
    const batch = await deps.claim(Math.min(opts.batchSize, opts.maxOrders - summary.checked));
    if (batch.length === 0) break;
    const fresh = batch.filter((o) => !seen.has(o.id));
    for (const o of batch) if (seen.has(o.id)) await releaseQuietly(o);
    if (fresh.length === 0) break;
    const checkOne = async (order: PollOrder) => {
      if (overBudget()) { summary.stopped = "time_budget"; await releaseQuietly(order); return; }
      seen.add(order.id);
      summary.checked++;
      let released = false;
      try {
        const courier = deps.courierFor(order);
        const code = courier?.code?.toLowerCase();
        if (!courier || !courier.active || !isCourierProvider(code)) { summary.skipped++; return; }
        const lookup = await lookupWithPolicy(deps, code, order, opts);
        if (lookup.kind !== "ok") {
          summary.errors.push({ order_id: order.id, order_number: order.order_number, error: lookup.kind === "http" ? `lookup_http_${lookup.status}` : `lookup_${lookup.kind}` });
          return;
        }
        const c = classifyCourierStatus(code, lookup.raw);
        const result = await deps.apply(applyInput(order.id, c, "polling", order, order.lease_token));
        released = true; // the database releases the lease with every decision
        if (result.result === "applied") {
          summary.updated++;
          summary.updates.push({ order_id: order.id, order_number: order.order_number, from: order.status, to: result.status ?? order.status });
          // Partial Delivered has no customer SMS template; never send a delivery message for it.
          if (result.status !== "partial_delivered") {
            try { await deps.notify(order.id, result.status ?? order.status); } catch { /* notification never changes the order */ }
          }
        } else if (result.result === "failed") {
          released = false;
          summary.errors.push({ order_id: order.id, order_number: order.order_number, error: `apply_${result.reason ?? "failed"}` });
        } else {
          summary[result.result]++;
        }
      } catch {
        summary.errors.push({ order_id: order.id, order_number: order.order_number, error: "processing_failed" });
      } finally {
        if (!released) await releaseQuietly(order);
      }
    };
    const width = Math.max(1, Math.floor(opts.concurrency));
    for (let i = 0; i < fresh.length; i += width) {
      await Promise.all(fresh.slice(i, i + width).map(checkOne));
      await deps.sleep(opts.pauseMs);
    }
  }
  return summary;
}