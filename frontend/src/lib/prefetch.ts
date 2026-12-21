/**
 * Lightweight prefetch helpers for perceived-instant navigation.
 *
 * Two mechanisms:
 *
 * 1. `prefetchProductDetailChunk` — dynamically imports the ProductDetail
 *    page chunk. Called on ProductCard hover / touchstart so the JS is
 *    already parsed by the time the click happens.
 *
 * 2. `prefetchProductBySlug` — warms the React Query cache with the exact
 *    query `useProduct(slug)` will fire on mount. When the user lands on
 *    the product page the hook returns cached data synchronously and the
 *    Buy Now / Add to Cart region renders without a loading state.
 *
 * Both are idempotent and cheap. No-op on the server.
 */
import type { QueryClient } from "@tanstack/react-query";
import { productDetailQuery } from '@/lib/productDetailQuery';
import { publicCatalogCache } from '@/lib/publicCatalogCache';
import { getOptimizedImageUrl } from "@/lib/imageUtils";
import { fetchProductListing } from '@/lib/productListing';

let productChunkPromise: Promise<unknown> | null = null;
export const prefetchProductDetailChunk = () => {
  if (typeof window === "undefined") return;
  if (!productChunkPromise) {
    productChunkPromise = import("@/pages/ProductDetail").catch(() => {
      productChunkPromise = null;
    });
  }
  return productChunkPromise;
};

let shopChunkPromise: Promise<unknown> | null = null;
export const prefetchShopChunk = () => {
  if (typeof window === "undefined") return;
  if (!shopChunkPromise) {
    shopChunkPromise = import("@/pages/Shop").catch(() => {
      shopChunkPromise = null;
    });
  }
  return shopChunkPromise;
};

let cartChunkPromise: Promise<unknown> | null = null;
export const prefetchCartChunk = () => {
  if (typeof window === "undefined") return;
  if (!cartChunkPromise) {
    cartChunkPromise = import("@/pages/Cart").catch(() => {
      cartChunkPromise = null;
    });
  }
  return cartChunkPromise;
};

/**
 * Populate the React Query cache with product data BEFORE the user clicks.
 * Uses the same queryKey shape as `useProduct(slug)`.
 */
export const prefetchProductBySlug = (
  queryClient: QueryClient,
  slug: string,
) => {
  if (!slug) return;
  queryClient.prefetchQuery(productDetailQuery(slug));
};

/**
 * Preload the LCP image of the target product so it starts downloading
 * during the same hover that prefetches the chunk. By the time the user
 * clicks, the image is often already decoded.
 */
export const prefetchImage = (url: string | null | undefined) => {
  if (!url || typeof window === "undefined") return;
  // Measured 2026-09-22: prefetching the raw object URL downloaded the
  // full-resolution original (47 KB jpeg on /shop) that the gallery never
  // uses — the gallery renders the transformed 600px WebP variant. Prefetch
  // that exact variant instead so the hop is a cache hit, not a second file.
  const href = getOptimizedImageUrl(url, 600);
  if (document.querySelector(`link[data-prefetch-img="${href}"]`)) return;
  const link = document.createElement("link");
  link.rel = "prefetch";
  link.as = "image";
  link.href = href;
  link.setAttribute("data-prefetch-img", href);
  document.head.appendChild(link);
};

/**
 * Warm the storefront-critical caches during idle time so header nav,
 * category tiles, and featured grids feel instant on the first hop.
 * Prefetches:
 *   - Featured products list (also drives the homepage grid)
 *   - Active categories (nav / footer / mega-menu)
 *   - Active brands (brand landing pages)
 */
export const prefetchPopularStorefrontData = (queryClient: QueryClient) => {
  if (typeof window === "undefined") return;

  // Featured products — mirrors useProducts({ featured: true, limit: 8 })
  queryClient.prefetchQuery({
    queryKey: ["products", { featured: true, limit: 8 }],
    ...publicCatalogCache,
    queryFn: async () => {
      const products = await fetchProductListing({ featured: true, limit: 8 });
      // Warm the LCP image of the first featured product for the next hop.
      prefetchImage(products[0]?.images?.[0]?.image_url);
      return products;
    },
  });

  // Categories and brands are deliberately NOT prefetched here.
  // Measured: the `["categories", undefined]` (full-column `select *`) and
  // `["brands", "active"]` entries were never read by any storefront screen —
  // the header, mega menu, footer and homepage showcase all use
  // `useCategoryTree` (`["category-tree"]`), and brands are only used in
  // /shop filters and the admin panel. Both were pure extra requests on the
  // first load.
};

