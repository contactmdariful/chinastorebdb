import type { QueryClient } from "@tanstack/react-query";
import { supabase } from "@/integrations/supabase/client";
import { isPublicKey } from "@/lib/queryPersist";

/**
 * Keeps cached storefront data honest. The database bumps
 * `storefront_revision.rev` on every change to public data (products, prices,
 * stock, banners, menus, settings…). The browser compares it on boot, when
 * the tab becomes visible again, and with visible-tab polling (at most once per
 * STOREFRONT_REVISION_POLL_MS); any change refetches
 * all public queries so customers never need to clear their cache.
 */
const REV_KEY = "zb_rev";
/** Visible tabs re-check the revision every 2 minutes (one tiny request). */
export const STOREFRONT_REVISION_POLL_MS = 2 * 60_000;
/** Returning to the tab re-checks if the last check is older than this. */
export const STOREFRONT_REVISION_FOCUS_MS = 30_000;
/** Admin tabs announce saved public changes to storefront tabs in this browser. */
export const STOREFRONT_CHANGE_CHANNEL = 'zb-storefront-changed';
const clients = new WeakSet<QueryClient>();

export function setupStorefrontRevision(qc: QueryClient): () => void {
  const noop = () => {};
  if (typeof window === "undefined" || window.location.pathname.startsWith("/admin")) return noop;
  // Build snapshots already share fresh responses; avoid an extra invalidate
  // cycle on every prerender tab. Real visitors still revalidate as usual.
  if (navigator.webdriver) return noop;
  if (clients.has(qc)) return noop;
  clients.add(qc);

  const refreshPublic = () =>
    // One global revision cannot identify the changed table. Keep invalidating
    // all public data, but join pending refreshes rather than cancel/restart them.
    qc.invalidateQueries({ predicate: (q) => isPublicKey(q.queryKey) }, { cancelRefetch: false });

  const apply = (rev: number | null | undefined) => {
    if (rev == null) return;
    let stored: string | null = null;
    try { stored = localStorage.getItem(REV_KEY); } catch { /* ignore */ }
    if (stored !== String(rev)) {
      try { localStorage.setItem(REV_KEY, String(rev)); } catch { /* ignore */ }
      // First visit (no stored rev): prerendered HTML may be older than the
      // database, so refresh once in the background too.
      refreshPublic();
    }
  };

  let pending: Promise<void> | undefined;
  let lastCheck = 0;
  const check = () => {
    if (window.location.pathname.startsWith('/admin')) return Promise.resolve();
    if (pending) return pending;
    lastCheck = Date.now();
    pending = (async () => {
      try {
        const { data } = await supabase.from("storefront_revision" as never).select("rev").eq("id", 1).maybeSingle();
        apply((data as { rev?: number } | null)?.rev);
      } finally { pending = undefined; }
    })();
    return pending;
  };

  const cleanups: Array<() => void> = [];
  const start = () => {
    check().catch(() => {});
    // Light polling instead of Realtime: postgres_changes made the small
    // database constantly decode WAL, starving login and data requests.
    // Each check is one logged request, so both the timer and tab-return
    // checks are limited to one per window.
    const due = () => Date.now() - lastCheck >= STOREFRONT_REVISION_POLL_MS;
    const interval = setInterval(() => {
      if (document.visibilityState === "visible" && due()) check().catch(() => {});
    }, STOREFRONT_REVISION_POLL_MS);
    const onVisible = () => {
      if (document.visibilityState === "visible" && Date.now() - lastCheck >= STOREFRONT_REVISION_FOCUS_MS) {
        check().catch(() => {});
      }
    };
    document.addEventListener("visibilitychange", onVisible);
    cleanups.push(() => { clearInterval(interval); document.removeEventListener("visibilitychange", onVisible); });
    // An admin save in another tab of this browser: check right away.
    try {
      const channel = new BroadcastChannel(STOREFRONT_CHANGE_CHANNEL);
      channel.onmessage = () => { check().catch(() => {}); };
      cleanups.push(() => channel.close());
    } catch { /* BroadcastChannel unavailable: polling still applies */ }
  };

  // Don't compete with first paint.
  let startTimer: ReturnType<typeof setTimeout> | undefined;
  const onLoad = () => { startTimer = setTimeout(start, 300); };
  if (document.readyState === "complete") onLoad();
  else window.addEventListener("load", onLoad, { once: true });
  return () => {
    clearTimeout(startTimer);
    window.removeEventListener("load", onLoad);
    cleanups.splice(0).forEach((fn) => fn());
    clients.delete(qc);
  };
}

/**
 * Admin side: after any successful admin save, tell storefront tabs open in the
 * same browser to re-check the revision immediately (no 2-minute wait).
 */
/** Tell storefront tabs in this browser that public data was just saved. */
export function announceStorefrontChange() {
  if (typeof BroadcastChannel === "undefined") return;
  try {
    const channel = new BroadcastChannel(STOREFRONT_CHANGE_CHANNEL);
    channel.postMessage({ at: Date.now() });
    channel.close();
  } catch { /* ignore */ }
}

export function setupAdminChangeBroadcast(qc: QueryClient) {
  if (typeof window === "undefined" || typeof BroadcastChannel === "undefined") return;
  let channel: BroadcastChannel;
  try { channel = new BroadcastChannel(STOREFRONT_CHANGE_CHANNEL); } catch { return; }
  let timer: ReturnType<typeof setTimeout> | undefined;
  qc.getMutationCache().subscribe((event) => {
    if (event.type !== "updated" || event.action.type !== "success") return;
    if (!window.location.pathname.startsWith("/admin")) return;
    clearTimeout(timer);
    // Let the database trigger commit the new revision first.
    timer = setTimeout(() => { try { channel.postMessage({ at: Date.now() }); } catch { /* ignore */ } }, 500);
  });
}
