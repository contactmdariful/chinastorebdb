/** Order team rules shared by the screens: the note kinds, quick notes, the call timer (SLA) and "no action without a note". */

export type NoteKind = 'call' | 'customer' | 'internal';

export const NOTE_KINDS: { value: NoteKind; label: string }[] = [
  { value: 'call', label: 'Call' },
  { value: 'customer', label: 'Customer said' },
  { value: 'internal', label: 'Internal' },
];

/** One-click notes for the usual call outcomes; staff can add a few words after picking one. */
export const QUICK_NOTES: { text: string; kind: NoteKind }[] = [
  { text: 'Did not pick up', kind: 'call' },
  { text: 'Phone switched off', kind: 'call' },
  { text: 'Confirmed by phone', kind: 'call' },
  { text: 'Address confirmed', kind: 'call' },
  { text: 'Asked to call later', kind: 'customer' },
  { text: 'Wants to change size / colour', kind: 'customer' },
  { text: 'Will think about it', kind: 'customer' },
];

export interface OrderNote { id: string; order_id?: string; user_id: string | null; user_name: string; kind: string; body: string; pinned: boolean; created_at: string }
export interface TeamMember { user_id: string; name: string; role: string }

export interface OrderTeamSettings {
  /** A note is needed to cancel an order. */
  requireNoteOnCancel: boolean;
  /** A note is needed to move an order back to an earlier status. */
  requireNoteOnBack: boolean;
  /** Leaving a Pending order that you opened, without a note and without changing it, asks what happened. */
  requireNoteOnLeave: boolean;
  minNoteChars: number;
  /** Minutes a new order may wait for its first call or note before it turns red. */
  slaCallMinutes: number;
  /** Minutes after which managers see it as an alert. */
  slaAlertMinutes: number;
}

export const ORDER_TEAM_DEFAULTS: OrderTeamSettings = {
  requireNoteOnCancel: true, requireNoteOnBack: true, requireNoteOnLeave: true, minNoteChars: 5, slaCallMinutes: 15, slaAlertMinutes: 30,
};
export const ORDER_TEAM_SETTING_KEY = 'order_team';

/** A note is long enough to count (letters and digits, not just spaces or dots). */
export function noteIsEnough(text: string, min: number): boolean {
  return text.replace(/[\s.\-_,!?]/g, '').length >= Math.max(1, min);
}

export type SlaState = 'ok' | 'due' | 'alert';
export interface SlaOrder { status: string; created_at: string; first_contact_at?: string | null; is_deleted?: boolean | null }

/** Old orders (older than a day) are never timed: the clock is for new ones nobody has touched yet. */
const SLA_WINDOW_MS = 24 * 3600_000;

/**
 * The call timer of a new order. Only a Pending order that staff have not touched yet is timed: it turns "due" after
 * slaCallMinutes and "alert" after slaAlertMinutes (managers' attention). Null means not timed.
 */
export function slaState(o: SlaOrder, settings: Pick<OrderTeamSettings, 'slaCallMinutes' | 'slaAlertMinutes'>, now = Date.now()): { state: SlaState; minutes: number } | null {
  if (o.status !== 'pending' || o.first_contact_at || o.is_deleted) return null;
  const age = now - new Date(o.created_at).getTime();
  if (!Number.isFinite(age) || age < 0 || age > SLA_WINDOW_MS) return null;
  const minutes = Math.floor(age / 60_000);
  return { state: minutes >= settings.slaAlertMinutes ? 'alert' : minutes >= settings.slaCallMinutes ? 'due' : 'ok', minutes };
}

/** "12m", "1h 5m": how long an order has been waiting. */
export function waitingLabel(minutes: number): string {
  return minutes < 60 ? `${minutes}m` : `${Math.floor(minutes / 60)}h${minutes % 60 ? ` ${minutes % 60}m` : ''}`;
}

/** Orders that sit in Pending and still need a first call (for the "Overdue" counter). */
export function overdueCount(orders: readonly SlaOrder[], settings: OrderTeamSettings, now = Date.now()): { due: number; alert: number } {
  let due = 0;
  let alert = 0;
  for (const o of orders) {
    const s = slaState(o, settings, now);
    if (s?.state === 'alert') alert += 1;
    if (s && s.state !== 'ok') due += 1;
  }
  return { due, alert };
}

/** Who an order list row belongs to, for the "Assigned to" filter: "me", "none", or a staff member's id. */
export function matchesAssignee(order: { assigned_to?: string | null }, filter: string | undefined, myId: string | undefined): boolean {
  if (!filter || filter === 'all') return true;
  if (filter === 'none') return !order.assigned_to;
  if (filter === 'me') return !!myId && order.assigned_to === myId;
  return order.assigned_to === filter;
}
