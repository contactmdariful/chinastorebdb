/** Abandoned items come from recovery notes, so each saved cart needs its own query. */
export function orderItemsQueryKey(order: { id: string; status: string; notes?: string | null }) {
  return ['order-items', order.id, order.status, order.status === 'abandoned' ? order.notes ?? null : null] as const;
}