// Build-scoped only: never persist responses or cache orders/customer/auth data.
const PUBLIC_TABLES = new Set([
  'products', 'product_images', 'product_variants', 'product_categories',
  'product_specifications', 'categories', 'brands', 'sizes', 'colors',
  'banners', 'homepage_sections', 'menus', 'menu_items', 'footer_settings',
  'footer_links', 'theme_settings', 'static_pages', 'site_settings',
  'product_reviews', 'payment_methods', 'storefront_revision',
]);

export function createPublicResponseCache({ origin, anonKey, fetchImpl = fetch, timeoutMs = 12000 }) {
  const entries = new Map();
  let hits = 0;
  let misses = 0;
  return {
    stats: () => ({ hits, misses, entries: entries.size }),
    /**
     * CORS preflight for an allowlisted public table, answered inside the build. Without this every
     * cached read still sent its OPTIONS to Supabase (509 per build on 26 Nov), and on the build's
     * Chromium a read that followed a real preflight could reach Supabase directly.
     */
    preflight(url, method) {
      if (method !== 'OPTIONS') return null;
      let parsed;
      try { parsed = new URL(url); } catch { return null; }
      const table = parsed.pathname.match(/^\/rest\/v1\/([^/]+)$/)?.[1];
      if (parsed.origin !== origin || !PUBLIC_TABLES.has(table)) return null;
      return {
        status: 204,
        headers: {
          'access-control-allow-origin': '*',
          'access-control-allow-methods': 'GET, HEAD, OPTIONS',
          'access-control-allow-headers': 'authorization, apikey, content-type, accept, accept-profile, range, prefer, x-client-info',
          'access-control-max-age': '86400',
        },
        body: '',
      };
    },
    async respond(url, method, headers = {}) {
      const parsed = new URL(url);
      const table = parsed.pathname.match(/^\/rest\/v1\/([^/]+)$/)?.[1];
      const normalized = Object.fromEntries(Object.entries(headers).map(([k, v]) => [k.toLowerCase(), v]));
      // Anonymous public reads only. The app's client hard-codes its public key, which can differ
      // from the build's env key (measured 26 Nov: with preflights answered locally, all 404 build
      // reads still bypassed this cache on the build server while matching locally). A read is
      // anonymous when its Bearer token is the env key or its own apikey; a signed-in session
      // would carry a user JWT there instead and still bypasses the cache.
      const bearer = (normalized.authorization || '').replace(/^Bearer\s+/i, '');
      const publicKey = bearer && (bearer === anonKey || bearer === normalized.apikey) ? bearer : null;
      if (method !== 'GET' || parsed.origin !== origin || !PUBLIC_TABLES.has(table) || !publicKey) return null;
      const key = JSON.stringify([url, publicKey, normalized.accept, normalized.range, normalized['accept-profile'], normalized.prefer]);
      if (entries.has(key)) { hits++; return entries.get(key); }
      misses++;
      const pending = (async () => {
        try {
          const response = await fetchImpl(url, {
            headers: { ...normalized, apikey: publicKey, authorization: `Bearer ${publicKey}` },
            signal: AbortSignal.timeout(timeoutMs),
          });
          const body = await response.text();
          const result = {
            status: response.status,
            headers: {
              'content-type': response.headers.get('content-type') || 'application/json',
              'access-control-allow-origin': '*',
              'access-control-expose-headers': 'content-range',
              ...(response.headers.has('content-range') ? { 'content-range': response.headers.get('content-range') } : {}),
            },
            body,
          };
          if (!response.ok) entries.delete(key);
          return result;
        } catch (error) {
          entries.delete(key);
          throw error;
        }
      })();
      entries.set(key, pending);
      return pending;
    },
  };
}