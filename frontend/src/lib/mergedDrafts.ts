// When a customer places a real order, a database trigger
// (clear_incomplete_on_real_order) archives that phone's incomplete checkout
// draft in the same transaction. The draft is a copy of the order the customer
// just placed, so it must not appear in Trash as a "second" order. Drafts are
// kept in the database for history; this only decides what the Trash lists.

type OrderLike = {
  id: string;
  status: string;
  customer_phone: string;
  created_at: string;
  deleted_at?: string | null;
};

// The trigger runs inside the real order's insert, so deleted_at equals the
// real order's created_at; a small window absorbs clock/rounding differences.
const MERGE_WINDOW_MS = 10_000;

export function isMergedDraft(draft: OrderLike, liveOrders: OrderLike[]): boolean {
  if (draft.status !== 'abandoned' || !draft.deleted_at) return false;
  const archivedAt = new Date(draft.deleted_at).getTime();
  const draftCreated = new Date(draft.created_at).getTime();
  return liveOrders.some((order) => {
    if (order.id === draft.id || order.status === 'abandoned') return false;
    if (order.customer_phone !== draft.customer_phone) return false;
    const placedAt = new Date(order.created_at).getTime();
    return placedAt >= draftCreated && Math.abs(placedAt - archivedAt) <= MERGE_WINDOW_MS;
  });
}

export function visibleTrash<T extends OrderLike>(trashed: T[], liveOrders: OrderLike[]): T[] {
  return trashed.filter((order) => !isMergedDraft(order, liveOrders));
}
