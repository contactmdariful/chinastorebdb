/** Readable admin addresses: order number, product slug, landing page slug instead of long ids (old id links still work). */
export const isUuid = (v: string | undefined | null) => !!v && /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(v);

/** /admin/orders/514 — an incomplete order has no number yet, so it keeps its id. */
export const orderPath = (o: { id: string; order_number?: string | number | null }) => `/admin/orders/${encodeURIComponent(String(o.order_number || o.id))}`;

/** Shows the readable address in the bar without reloading the page (old id links turn into the short one). */
export function showAddress(path: string) {
  try { if (window.location.pathname !== path) window.history.replaceState(window.history.state, '', path + window.location.search + window.location.hash); } catch { /* not important */ }
}
