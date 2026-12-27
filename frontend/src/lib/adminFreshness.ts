import type { QueryClient } from '@tanstack/react-query';

/**
 * Admin pages show what is in the database right now, without a browser reload.
 *
 * The app caches data for 5 minutes so the storefront feels instant. In the admin that made saved
 * changes look lost (price changed, list still old) until a reload. Here, on /admin:
 *  - any successful save — a mutation, a direct table write, an upload or a changing RPC — refreshes
 *    the queries on screen (the rest are marked stale and refresh when opened);
 *  - pages re-check their data when opened again or when the tab comes back (freshQueryDefaults).
 */
const READ_RPCS = new Set([
  'get_admin_auth_context', 'storefront_bootstrap', 'admin_dashboard_summary', 'public_order_number', 'staff_product_costs', 'staff_order_risk', 'admin_risk_rules', 'my_security', 'admin_security_overview',
  'admin_list_review_phones', 'public_order_lookup_secure', 'admin_finance_report', 'admin_finance_series', 'admin_finance_breakdown', 'admin_finance_closings', 'admin_order_finance', 'admin_courier_payments',
  'admin_orders_finance', 'admin_coupons', 'public_coupon_quote', 'public_offer_quote', 'public_order_bump', 'public_popups', 'admin_popups', 'admin_offers', 'admin_meta_event_stats', 'admin_stock_held', 'admin_inventory', 'admin_stock_movements', 'admin_stock_orders',
]);

/** Query defaults that are fresher on /admin (re-check on open and tab return) and cache-first on the storefront. */
export const isAdminPath = () => typeof window !== 'undefined' && window.location.pathname.startsWith('/admin');
export const freshQueryDefaults = {
  staleTime: () => (isAdminPath() ? 5_000 : 5 * 60 * 1000),
  refetchOnMount: () => isAdminPath(),
  refetchOnWindowFocus: () => isAdminPath(),
};

let client: QueryClient | null = null;
let timer: ReturnType<typeof setTimeout> | undefined;

function refreshSoon() {
  if (!client || !isAdminPath() || !recentUserInput()) return;
  clearTimeout(timer);
  // Several writes in a row (save + log + upload) → one refresh.
  timer = setTimeout(() => { client?.invalidateQueries({ refetchType: 'active' }, { cancelRefetch: false }); }, 400);
}

/** Is this backend request a change (not a read)? */
export function isBackendWrite(url: string, method: string): boolean {
  const m = method.toUpperCase();
  if (m === 'GET' || m === 'HEAD' || m === 'OPTIONS') return false;
  let path: string;
  try { path = new URL(url, 'http://x').pathname; } catch { return false; }
  if (path.startsWith('/rest/v1/rpc/')) {
    const name = path.slice('/rest/v1/rpc/'.length);
    return !READ_RPCS.has(name);
  }
  // Storage reads that use POST: listing a folder, signing a URL, file info.
  if (/^\/storage\/v1\/object\/(list|sign|info)\//.test(path)) return false;
  return path.startsWith('/rest/v1/') || path.startsWith('/storage/v1/object');
}

// Saves come from a person: a click or a key press shortly before. A write that happens on its own
// (something running while a page loads) must not refresh the page, or the refresh could start the
// same write again and loop.
let lastInput = 0;
const USER_WINDOW_MS = 15_000;
export function noteUserInput(at = Date.now()) { lastInput = at; }
export function recentUserInput(now = Date.now()) { return now - lastInput <= USER_WINDOW_MS; }

/** Called by the backend fetch after every response. */
export function noteBackendResponse(url: string, method: string, ok: boolean) {
  if (ok && isBackendWrite(url, method)) refreshSoon();
}

export function setupAdminFreshness(qc: QueryClient) {
  client = qc;
  if (typeof window !== 'undefined') {
    for (const type of ['pointerdown', 'keydown'] as const) window.addEventListener(type, () => noteUserInput(), { capture: true, passive: true });
  }
  qc.getMutationCache().subscribe((event) => {
    if (event.type === 'updated' && event.action.type === 'success') refreshSoon();
  });
}
