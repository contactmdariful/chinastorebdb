/**
 * Homepage bootstrap: hydrate React Query cache from data inlined into the
 * prerendered HTML so the Hero and Category showcase paint synchronously,
 * with zero network requests, on the very first hydration frame.
 *
 * Prerender writes:
 *   <script id="__HOMEPAGE_BOOTSTRAP__" type="application/json">
 *     {"banners":[...], "categoryTree":[...], "ts": 1712345678901}
 *   </script>
 *
 * This module reads it once at import time and seeds `queryClient` with the
 * same query keys the components use (`['banners']`, `['category-tree']`).
 * With the app-wide `staleTime: 5min` and `refetchOnMount: false`, no
 * network request fires until the data is genuinely stale — critical for
 * Facebook / Messenger / Instagram in-app browsers where the first API
 * roundtrip is the dominant bottleneck.
 */
import type { QueryClient } from "@tanstack/react-query";
import { toProductWithDetails } from "@/lib/productDetailQuery";
import { seedSiteSettings } from "@/lib/siteSettingsCache";

interface HomepageBootstrapPayload {
  banners?: unknown[];
  categoryTree?: unknown[];
  ts?: number;
}

const BOOTSTRAP_ELEMENT_ID = "__HOMEPAGE_BOOTSTRAP__";
// Only trust bootstrapped data for 30 minutes; after that we let the query
// fetch normally so stale content doesn't linger forever.
const BOOTSTRAP_MAX_AGE_MS = 30 * 60_000;

function readBootstrap(): HomepageBootstrapPayload | null {
  if (typeof document === "undefined") return null;
  const el = document.getElementById(BOOTSTRAP_ELEMENT_ID);
  if (!el || !el.textContent) return null;
  try {
    const parsed = JSON.parse(el.textContent) as HomepageBootstrapPayload;
    if (typeof parsed.ts === "number" && Date.now() - parsed.ts > BOOTSTRAP_MAX_AGE_MS) {
      return null;
    }
    return parsed;
  } catch {
    return null;
  }
}

let seeded = false;

export function seedHomepageQueries(queryClient: QueryClient): void {
  seedSiteSettings(queryClient);
  seedListingQueries(queryClient);
  if (seeded) return;
  const payload = readBootstrap();
  if (!payload) return;

  if (Array.isArray(payload.banners)) {
    queryClient.setQueryData(["banners"], payload.banners);
  }
  if (Array.isArray(payload.categoryTree)) {
    queryClient.setQueryData(["category-tree"], payload.categoryTree);
  }
  seeded = true;
}

export function seedListingQueries(queryClient: QueryClient): void {
  if (typeof document === 'undefined') return;
  const el = document.getElementById('__LISTING_BOOTSTRAP__');
  if (!el?.textContent) return;
  try {
    const payload = JSON.parse(el.textContent);
    if (payload.path !== window.location.pathname || !Number.isFinite(payload.ts)
      || Date.now() - payload.ts > BOOTSTRAP_MAX_AGE_MS || !Array.isArray(payload.queries)) return;
    const allowed = ['products-paged', 'products-price-bounds', 'categories-grouped', 'category-tree', 'brands'];
    for (const query of payload.queries) {
      if (!Array.isArray(query.key) || !allowed.includes(query.key[0])) continue;
      queryClient.setQueryData(query.key, query.data, { updatedAt: payload.ts });
    }
  } catch { /* Invalid snapshot: fall back to the normal public read. */ }
}

/**
 * Product bootstrap: prerender embeds the product, its variants and the active
 * colour list into each /product/<slug> page so the title, price, gallery and
 * the Buy Now / Add to Cart block paint on the first frame with no network
 * roundtrip. Measured before this: the buy area was a skeleton for ~5-6s on a
 * fast connection because the product request did not even start until ~3.9s.
 *
 * `useProduct` still refetches in the background (refetchOnMount: 'always'),
 * so a stale cached HTML can never show an outdated price or stock state for
 * longer than one request.
 */
const PRODUCT_BOOTSTRAP_ELEMENT_ID = "__PRODUCT_BOOTSTRAP__";

interface ProductBootstrapPayload {
  slug?: string;
  product?: { id?: string } | null;
  /** Server-rendered page (Laravel): the raw REST row, current at request time. */
  row?: Record<string, unknown> | null;
  variants?: unknown[] | null;
  colors?: unknown[] | null;
  ts?: number;
}

let productSeeded = false;

export function seedProductQueries(queryClient: QueryClient): void {
  if (productSeeded) return;
  if (typeof document === "undefined") return;
  const el = document.getElementById(PRODUCT_BOOTSTRAP_ELEMENT_ID);
  if (!el?.textContent) return;

  let payload: ProductBootstrapPayload;
  try {
    payload = JSON.parse(el.textContent) as ProductBootstrapPayload;
  } catch {
    return;
  }
  if (typeof payload.ts === "number" && Date.now() - payload.ts > BOOTSTRAP_MAX_AGE_MS) return;
  if (payload.row && !payload.product) payload.product = toProductWithDetails(payload.row);
  if (!payload.slug || !payload.product) return;

  // Only seed when the snapshot matches the page actually being viewed.
  if (decodeURIComponent(window.location.pathname) !== `/product/${payload.slug}`) return;

  queryClient.setQueryData(["product", payload.slug], payload.product);
  const productId = payload.product.id;
  if (productId && Array.isArray(payload.variants)) {
    queryClient.setQueryData(["product-variants", productId], payload.variants);
  }
  if (Array.isArray(payload.colors)) {
    queryClient.setQueryData(["colors", "active"], payload.colors);
  }
  productSeeded = true;
}
