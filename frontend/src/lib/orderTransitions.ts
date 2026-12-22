/**
 * Staff-facing order status transitions and contextual actions for the Orders list.
 * Mirrors the server guard (staged migration `order-status-ux/sql/status-transition-guard.sql`):
 * the browser may only move an order along these edges; courier webhooks/polling and server RPCs
 * (Phase 3B apply_courier_status, Phase 3C-A staff RPCs) keep their own rules and are not limited here.
 */
import { lifecycleStage, type LifecycleOrder } from '@/lib/orderStage';

export type Status = 'pending' | 'confirmed' | 'shipped' | 'delivered' | 'cancelled' | 'returned' | 'partial_delivered' | 'abandoned';

/** Manual staff edges. Delivered/returned/cancelled are closed; pending can never jump to Shipped. */
export const STAFF_TRANSITIONS: Record<Status, Status[]> = {
  pending: ['confirmed', 'cancelled'],
  abandoned: ['confirmed', 'cancelled'],
  confirmed: ['shipped', 'cancelled'],
  shipped: ['delivered', 'partial_delivered', 'returned'],
  partial_delivered: ['delivered', 'returned'],
  delivered: ['returned'],
  returned: [],
  cancelled: [],
};

export interface TransitionOrder extends LifecycleOrder {
  id: string;
  updated_at?: string;
  packing_status?: string | null;
  return_status?: string | null;
  courier_id?: string | null;
  tracking_code?: string | null;
}

/** Why a move is refused, or null when the browser may request it (server re-checks). */
export function transitionError(o: TransitionOrder, to: string, opts: { lifecycle: boolean } = { lifecycle: false }): string | null {
  const from = o.status as Status;
  if (from === to) return 'Order already has this status';
  if (!(STAFF_TRANSITIONS[from] ?? []).includes(to as Status)) return `${label(from)} orders cannot be changed to ${label(to)}`;
  if (to === 'shipped' && ['booked', 'booking', 'uncertain'].includes(o.booking_status ?? '')) {
    // Phase 3C-A: a booked parcel becomes Shipped only from the courier's verified pickup event.
    return 'Shipped is set by the courier pickup update, not manually';
  }
  if (to === 'cancelled' && opts.lifecycle && (o.booking_status === 'booking' || o.booking_status === 'uncertain')) {
    return 'Resolve the courier booking before cancelling';
  }
  return null;
}

export const STATUS_LABEL: Record<string, string> = {
  pending: 'Pending', confirmed: 'Confirmed', shipped: 'Shipped', delivered: 'Delivered', cancelled: 'Cancelled',
  returned: 'Returned', partial_delivered: 'Partial Delivered', abandoned: 'Incomplete',
};
const label = (s: string) => STATUS_LABEL[s] ?? s;

export type ActionKey =
  | 'confirm' | 'follow_up' | 'back_to_new' | 'prepare' | 'book' | 'resolve_booking' | 'refresh' | 'mark_delivered'
  | 'mark_partial' | 'mark_returned' | 'record_return' | 'inspect_return' | 'receive_return' | 'cancel' | 'undo_delivery';

export interface StatusAction {
  key: ActionKey;
  label: string;
  /** Status the action writes directly, if any (others open an existing workflow). */
  to?: Status;
  confirm?: string;
  destructive?: boolean;
}

export interface ActionContext { lifecycle: boolean; courierOps: boolean; canEdit: boolean; /** Follow-up calls without the rest of Phase 3C-A. */ followUp?: boolean; /** Admin: undo a delivery marked by mistake. */ canUndoDelivery?: boolean }

/**
 * The parcel came back to the warehouse: Partial Delivered (customer paid only the delivery charge),
 * Cancelled after courier handover (has a consignment), or Returned but not yet inspected.
 * staff_receive_return restocks the good items once; a Partial Delivered order stays Partial Delivered (its cash is income), others become Returned.
 */
export function canReceiveReturn(o: { status: string; consignment_id?: string | null; return_status?: string | null; stock_out_at?: string | null; stock_released_at?: string | null }): boolean {
  if (o.return_status === 'inspected') return false;
  return o.status === 'partial_delivered' || o.status === 'returned' || (o.status === 'cancelled' && !o.stock_released_at && (!!o.consignment_id || !!o.stock_out_at));
}

/** Only actions valid for the order's current state. Empty for closed orders or read-only staff. */
export function statusActions(o: TransitionOrder, ctx: ActionContext): StatusAction[] {
  if (!ctx.canEdit) return [];
  const st = lifecycleStage(o);
  const a: StatusAction[] = [];
  const ok = (to: Status) => transitionError(o, to, ctx) === null;
  if (canReceiveReturn(o)) a.push({ key: 'receive_return', label: 'Return Received (restock)' });
  if (o.status === 'pending' || o.status === 'abandoned') {
    if (ok('confirmed')) a.push({ key: 'confirm', label: 'Confirm Order', to: 'confirmed', confirm: 'The customer has confirmed this order. This is the one genuine confirmation for the order.' });
    if (ctx.lifecycle && o.status === 'pending') a.push({ key: 'follow_up', label: st === 'waiting_for_call' || st === 'needs_decision' ? 'Open Follow-up Call' : 'Move to Follow-up / Call' });
    else if (ctx.followUp && o.status === 'pending') {
      const waiting = st === 'waiting_for_call' || st === 'needs_decision';
      a.push({ key: 'follow_up', label: waiting ? 'Change Follow-up Call' : 'Move to Follow-up Call' });
      if (waiting) a.push({ key: 'back_to_new', label: 'Back to New' });
    }
  }
  if (o.status === 'confirmed') {
    if (st === 'booking' || st === 'booking_failed' || st === 'booking_uncertain') a.push({ key: 'resolve_booking', label: 'Resolve Booking Issue' });
    else if (st === 'waiting_for_pickup') a.push({ key: 'refresh', label: 'Refresh Courier Status' });
    else {
      if (ctx.lifecycle && o.packing_status !== 'packed') a.push({ key: 'prepare', label: 'Prepare for Booking (Packed)', confirm: 'Mark this order as packed and ready to book?' });
      a.push({ key: 'book', label: ctx.lifecycle ? 'Book with Courier' : 'Ship / Book with Courier' });
    }
  }
  if (o.status === 'shipped') {
    if (o.consignment_id) a.push({ key: 'refresh', label: 'Refresh Courier Status' });
    if (ok('delivered')) a.push({ key: 'mark_delivered', label: 'Mark Delivered', to: 'delivered', confirm: 'Only mark delivered when the courier has confirmed full delivery. Payment is marked received automatically.' });
    if (ok('partial_delivered')) a.push({ key: 'mark_partial', label: 'Record Partial Delivery', to: 'partial_delivered', confirm: 'Part of the parcel was delivered. This is not a completed delivery.' });
    if (ok('returned')) a.push({ key: 'mark_returned', label: 'Record Return', to: 'returned', confirm: 'The parcel is coming back. Stock is only restored after return inspection.', destructive: true });
  }
  if (o.status === 'partial_delivered') {
    if (ctx.courierOps) a.push({ key: 'record_return', label: 'Confirm Warehouse Receipt' });
    if (o.consignment_id) a.push({ key: 'refresh', label: 'Refresh Courier Status' });
    if (ok('delivered')) a.push({ key: 'mark_delivered', label: 'Mark Fully Delivered', to: 'delivered', confirm: 'Only when the courier confirms the rest was delivered.' });
    if (ok('returned')) a.push({ key: 'mark_returned', label: 'Record Return', to: 'returned', confirm: 'The undelivered part is coming back. Stock is only restored after inspection.', destructive: true });
  }
  if (o.status === 'delivered' && ctx.canUndoDelivery) a.push({ key: 'undo_delivery', label: 'Not Delivered Yet — Undo', confirm: 'Use only if this was marked Delivered by mistake and the courier still has the parcel. The order goes back to its status before delivery, payment goes back to unpaid, and courier updates continue.', destructive: true });
  if (o.status === 'delivered' && ok('returned')) a.push({ key: 'mark_returned', label: 'Record Customer Return', to: 'returned', confirm: 'This reverses a completed delivery. Stock is only restored after inspection.', destructive: true });
  if (ok('cancelled')) a.push({ key: 'cancel', label: 'Cancel Order', to: 'cancelled', confirm: 'Cancel this order? A reason is required.', destructive: true });
  return a;
}

export type Attention = { kind: 'staff' | 'courier' | 'none'; text: string };

/** Who the order is waiting on, shown under the badge. Courier waits never claim a pickup or delivery. */
export function attention(o: TransitionOrder, lifecycle: boolean): Attention {
  const st = lifecycleStage(o);
  // The courier put the parcel on the return list (Steadfast "listed for reversed back").
  if (o.return_status === 'expected' && canReceiveReturn(o)) return { kind: 'staff', text: 'Return on the way — press Return Received when the parcel reaches you (the courier does not report receipt)' };
  switch (st) {
    case 'pending': case 'calling': return { kind: 'staff', text: 'Needs confirmation call' };
    case 'waiting_for_call': return { kind: 'staff', text: 'Follow-up call scheduled' };
    case 'needs_decision': return { kind: 'staff', text: 'Needs staff decision' };
    case 'confirmed': return { kind: 'staff', text: lifecycle && o.packing_status !== 'packed' ? 'Pack, then book courier' : 'Ready to book courier' };
    case 'booking': return { kind: 'courier', text: 'Booking in progress' };
    case 'booking_failed': return { kind: 'staff', text: 'Booking failed — retry or fix' };
    case 'booking_uncertain': return { kind: 'staff', text: 'Booking unclear — check courier panel' };
    case 'waiting_for_pickup': return { kind: 'courier', text: 'Awaiting courier pickup update' };
    case 'shipped': return { kind: 'courier', text: 'Awaiting courier delivery update' };
    case 'partial_delivered': return o.return_status === 'inspected' ? { kind: 'none', text: 'Return received' } : { kind: 'staff', text: 'Partial — mark Return Received when the parcel is back' };
    case 'returned': return o.return_status === 'inspected' ? { kind: 'none', text: 'Return inspected' } : { kind: 'staff', text: 'Return needs inspection' };
    case 'abandoned': return { kind: 'staff', text: 'Incomplete checkout' };
    default: return { kind: 'none', text: 'No further action' };
  }
}

export interface StatusWriter {
  update(id: string, from: string, to: string): Promise<{ rows: number; error: { message: string } | null }>;
}

/**
 * Compare-and-set status write: only succeeds if the order still has the status the staff member saw,
 * so a webhook/poll that moved it first is never overwritten. Throws on rejection — callers must never
 * report success unless this resolves.
 */
export async function applyStatusChange(w: StatusWriter, o: TransitionOrder, to: Status, opts: { lifecycle: boolean }): Promise<void> {
  const why = transitionError(o, to, opts);
  if (why) throw new Error(why);
  const { rows, error } = await w.update(o.id, o.status, to);
  if (error) throw new Error(friendlyServerError(error.message));
  if (rows === 0) throw new Error('This order was changed by someone else or by a courier update. Refresh and try again.');
}

export function friendlyServerError(msg: string): string {
  const m = /Status change not allowed: (.+)/.exec(msg);
  return m ? `Not allowed: ${m[1]}` : msg;
}

/** Per-order in-flight guard: a second click while the first request runs is ignored. */
export function createSubmitGuard() {
  const busy = new Set<string>();
  return {
    isBusy: (id: string) => busy.has(id),
    async run<T>(id: string, fn: () => Promise<T>): Promise<T | undefined> {
      if (busy.has(id)) return undefined;
      busy.add(id);
      try { return await fn(); } finally { busy.delete(id); }
    },
  };
}
