import { supabase } from '@/integrations/supabase/client';

/**
 * One request for the data every storefront page needs first (public.storefront_bootstrap).
 *
 * Measured before: 7 REST requests fired together on every first paint (site settings, banners,
 * footer settings, footer links, categories, homepage sections, header menu). On the small
 * database each parallel request opened its own connection after idle periods and took ~1.2 s;
 * the revision check then fired the same set again.
 *
 * Each covered read asks `viaBoot` first. While the bootstrap is in flight, and for a short window
 * after it arrives, reads are answered from it (no extra request; this also covers the revision
 * check's refresh right after load). Afterwards, or if the bootstrap fails or a slice has an
 * unexpected shape, every read uses its own original request, so nothing depends on this module.
 * Never started for admin pages or the prerenderer (which has its own build cache).
 */
export type BootSlice =
  | 'site_settings' | 'banners' | 'footer_settings' | 'footer_links'
  | 'categories' | 'homepage_sections' | 'header_menu';

type Payload = Partial<Record<BootSlice, unknown>>;

/** Answers taken from the bootstrap reflect the database at most this long ago. */
export const BOOT_REUSE_MS = 15_000;
/** A stuck bootstrap never holds the page: reads fall back to their own requests after this. */
export const BOOT_TIMEOUT_MS = 6_000;

let boot: Promise<Payload | null> | null = null;
let settledAt = 0;

const objectOrNull = (v: unknown) => v === null || (typeof v === 'object' && !Array.isArray(v));
const SHAPES: Record<BootSlice, (v: unknown) => boolean> = {
  site_settings: Array.isArray,
  banners: Array.isArray,
  footer_links: Array.isArray,
  categories: Array.isArray,
  homepage_sections: Array.isArray,
  footer_settings: objectOrNull,
  header_menu: (v) => v === null || (objectOrNull(v) && Array.isArray((v as { items?: unknown }).items)),
};

type Rpc = () => PromiseLike<{ data: unknown; error: unknown }>;
const defaultRpc: Rpc = () => supabase.rpc('storefront_bootstrap' as never);

export function startStorefrontBoot(rpc: Rpc = defaultRpc, env: { path: string; webdriver: boolean } | null = null) {
  if (boot) return;
  const path = env?.path ?? (typeof window !== 'undefined' ? window.location.pathname : '/admin');
  const webdriver = env?.webdriver ?? (typeof navigator !== 'undefined' && !!navigator.webdriver);
  if (path.startsWith('/admin') || webdriver) return;
  const request = Promise.resolve(rpc()).then(
    ({ data, error }) => (!error && data && typeof data === 'object' && !Array.isArray(data) ? data as Payload : null),
    () => null,
  );
  const timeout = new Promise<null>((resolve) => setTimeout(() => resolve(null), BOOT_TIMEOUT_MS));
  boot = Promise.race([request, timeout]).then((payload) => { settledAt = Date.now(); return payload; });
}

export async function viaBoot<T>(slice: BootSlice, fallback: () => Promise<T>): Promise<T> {
  if (boot && (settledAt === 0 || Date.now() - settledAt < BOOT_REUSE_MS)) {
    const payload = await boot;
    if (payload && slice in payload && SHAPES[slice](payload[slice])) return payload[slice] as T;
  }
  return fallback();
}

/** Test-only reset. */
export function resetStorefrontBootForTests() { boot = null; settledAt = 0; }
