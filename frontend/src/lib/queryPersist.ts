import { dehydrate, hydrate, type QueryClient } from "@tanstack/react-query";

/**
 * Remembers PUBLIC storefront data (banners, menus, products, settings…) in
 * localStorage so repeat visits paint instantly instead of waiting on the
 * data server (measured 0.5–5s per request). Cached data is shown at once
 * and every restored query is re-fetched in the background the first time a
 * page uses it, so prices/stock never stay stale.
 * Admin, order, customer and cart data is NEVER stored.
 */
const STORAGE_KEY = "zb_qc_v1";
const MAX_AGE_MS = 24 * 60 * 60 * 1000;

const PUBLIC_PREFIXES = [
  "banners", "categor", "homepage", "site-settings", "settings", "menus", "menu-",
  "footer", "products", "product", "featured", "new-arrivals", "related-products",
  "brands", "sizes", "colors", "static-page", "announcement", "theme", "review-stats",
];

export const isPublicKey = (key: readonly unknown[]): boolean => {
  const first = String(key[0] ?? "");
  if (!first || first.startsWith("admin") || first.includes("order") || first.includes("customer")) return false;
  return PUBLIC_PREFIXES.some((p) => first.startsWith(p));
};

export function setupQueryPersistence(qc: QueryClient) {
  if (typeof window === "undefined" || window.location.pathname.startsWith("/admin")) return;

  const restored = new Set<string>();
  try {
    const raw = localStorage.getItem(STORAGE_KEY);
    if (raw) {
      const parsed = JSON.parse(raw);
      if (parsed && Date.now() - parsed.t < MAX_AGE_MS && parsed.state) {
        // Never overwrite data already seeded from the prerendered HTML.
        parsed.state.queries = (parsed.state.queries || []).filter(
          (q: { queryHash: string }) => !qc.getQueryCache().get(q.queryHash)?.state.data,
        );
        hydrate(qc, parsed.state);
        parsed.state.queries.forEach((q: { queryHash: string }) => restored.add(q.queryHash));
      }
    }
  } catch {
    localStorage.removeItem(STORAGE_KEY);
  }

  // Background refresh of restored data the first time something uses it.
  qc.getQueryCache().subscribe((event) => {
    if (event.type === "observerAdded" && restored.has(event.query.queryHash)) {
      restored.delete(event.query.queryHash);
      // A mount or revision check may already have started this same read.
      // fetch() without cancelRefetch:false cancels/restarts a cached-data read.
      setTimeout(() => {
        if (event.query.state.fetchStatus === 'idle') {
          event.query.fetch(undefined, { cancelRefetch: false }).catch(() => {});
        }
      }, 0);
    }
  });

  let timer: ReturnType<typeof setTimeout> | undefined;
  const save = () => {
    try {
      const state = dehydrate(qc, {
        shouldDehydrateQuery: (q) => q.state.status === "success" && isPublicKey(q.queryKey),
      });
      localStorage.setItem(STORAGE_KEY, JSON.stringify({ t: Date.now(), state }));
    } catch {
      /* storage full or unavailable — ignore */
    }
  };
  qc.getQueryCache().subscribe((event) => {
    if (event.type !== "updated" || event.action.type !== "success") return;
    clearTimeout(timer);
    timer = setTimeout(save, 1500);
  });
}
