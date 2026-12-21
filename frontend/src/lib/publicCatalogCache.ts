/** Public catalog reads reuse navigation data; revision changes still invalidate it. */
export const PUBLIC_CATALOG_STALE_MS = 10 * 60_000;
export const publicCatalogCache = {
  staleTime: PUBLIC_CATALOG_STALE_MS,
  gcTime: 60 * 60_000,
  refetchOnWindowFocus: false,
  refetchOnMount: false,
} as const;