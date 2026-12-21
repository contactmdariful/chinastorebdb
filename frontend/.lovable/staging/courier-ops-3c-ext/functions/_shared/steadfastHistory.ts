// Offline adapter for the public Postman tracking[] shape. NOT wired to a deployed handler.
// Source shape evidence is not account compatibility, author attribution or pickup evidence.
export const HISTORY_EVENT_LIMIT = 200;

export interface HistoryEvent {
  sourceEventId: string;
  consignmentId: string;
  message: string | null;
  providerType: number | null;
  providerEventAt: string | null;
  providerUpdatedAt: string | null;
  timestampUnresolved: boolean;
  deliverymanId: string | null;
  stage: null;
  pickupVerified: false;
  location: null;
  riderName: null;
  riderPhone: null;
  riderNote: null;
}
export interface HistoryIssue { index: number; reason: string }
export interface HistoryResult {
  result: 'ok' | 'partial' | 'rejected';
  events: HistoryEvent[];
  issues: HistoryIssue[];
  duplicates: number;
}

function record(v: unknown): v is Record<string, unknown> {
  return typeof v === 'object' && v !== null && !Array.isArray(v);
}
function identifier(v: unknown): string | null {
  if (typeof v === 'number' && Number.isSafeInteger(v) && v >= 0) return String(v);
  if (typeof v !== 'string') return null;
  const id = v.trim();
  return id.length > 0 && id.length <= 100 ? id : null;
}
function explicitTime(v: unknown): string | null {
  if (typeof v !== 'string' || v.length > 64) return null;
  // Naive provider dates stay unresolved; Asia/Dhaka display does not establish source timezone.
  const match = /^(\d{4})-(\d{2})-(\d{2})T(\d{2}):(\d{2}):(\d{2})(?:\.\d{1,3})?(Z|[+-]\d{2}:\d{2})$/.exec(v);
  if (!match) return null;
  const [, y, m, d, h, minute, sec, offset] = match;
  const calendar = new Date(0);
  calendar.setUTCFullYear(Number(y), Number(m) - 1, Number(d));
  if (calendar.getUTCFullYear() !== Number(y) || calendar.getUTCMonth() !== Number(m) - 1 || calendar.getUTCDate() !== Number(d)) return null;
  if (Number(h) > 23 || Number(minute) > 59 || Number(sec) > 59) return null;
  if (offset !== 'Z') {
    const oh = Number(offset?.slice(1, 3));
    const om = Number(offset?.slice(4, 6));
    if (oh > 14 || om > 59 || (oh === 14 && om !== 0)) return null;
  }
  const millis = Date.parse(v);
  return Number.isFinite(millis) ? new Date(millis).toISOString() : null;
}

export function normalizeSteadfastHistory(body: unknown, expectedConsignmentId: unknown): HistoryResult {
  const rejected = (reason: string): HistoryResult => ({ result: 'rejected', events: [], issues: [{ index: -1, reason }], duplicates: 0 });
  const expected = identifier(expectedConsignmentId);
  if (!expected) return rejected('missing_expected_consignment');
  if (!record(body) || !Array.isArray(body.tracking)) return rejected('invalid_tracking_envelope');
  if (body.tracking.length > HISTORY_EVENT_LIMIT) return rejected('history_budget_exceeded');
  const events = new Map<string, { event: HistoryEvent; index: number }>();
  const conflicted = new Set<string>();
  const issues: HistoryIssue[] = [];
  let duplicates = 0;
  body.tracking.forEach((raw: unknown, index: number) => {
    const issue = (reason: string) => { issues.push({ index, reason }); };
    if (!record(raw)) { issue('invalid_event'); return; }
    const id = identifier(raw.id);
    const cid = identifier(raw.consignment_id);
    if (!id) { issue('invalid_event_id'); return; }
    if (!cid || cid !== expected) { issue('consignment_mismatch'); return; }
    // Never expose sender-hidden or unknown-visibility events by interpreting numeric user roles.
    if (![0, '0', false].includes(raw.hide_sender as never)) {
      issue(raw.hide_sender === 1 || raw.hide_sender === '1' || raw.hide_sender === true ? 'hidden_event' : 'visibility_unknown'); return;
    }
    if (raw.text !== null && raw.text !== undefined && typeof raw.text !== 'string') { issue('invalid_message'); return; }
    if (typeof raw.text === 'string' && raw.text.length > 500) { issue('message_budget_exceeded'); return; }
    const at = explicitTime(raw.created_at);
    const updated = explicitTime(raw.updated_at);
    const event: HistoryEvent = {
      sourceEventId: id, consignmentId: cid, message: typeof raw.text === 'string' ? raw.text.trim() || null : null,
      providerType: typeof raw.tracking_type === 'number' && Number.isSafeInteger(raw.tracking_type) ? raw.tracking_type : null,
      providerEventAt: at, providerUpdatedAt: updated,
      timestampUnresolved: (raw.created_at != null && at === null) || (raw.updated_at != null && updated === null),
      deliverymanId: identifier(raw.deliveryman_id), stage: null, pickupVerified: false,
      location: null, riderName: null, riderPhone: null, riderNote: null,
    };
    if (conflicted.has(id)) { issue('conflicting_duplicate'); return; }
    const previous = events.get(id);
    if (previous) {
      if (JSON.stringify(previous.event) === JSON.stringify(event)) { duplicates++; return; }
      // Changed IDs require a revision-aware persistence contract, not silent last-write-wins.
      events.delete(id); conflicted.add(id);
      issues.push({ index: previous.index, reason: 'conflicting_duplicate' }); issue('conflicting_duplicate'); return;
    }
    events.set(id, { event, index });
  });
  return { result: issues.length ? 'partial' : 'ok', events: [...events.values()].map(v => v.event), issues, duplicates };
}