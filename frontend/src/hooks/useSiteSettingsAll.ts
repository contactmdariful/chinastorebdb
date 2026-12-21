import { useQuery, useQueryClient, type UseQueryOptions } from '@tanstack/react-query';
import { useCallback } from 'react';
import { supabase } from '@/integrations/supabase/client';
import type { Json } from '@/integrations/supabase/types';
import { viaBoot } from '@/lib/storefrontBoot';
import { rememberSiteSettings } from '@/lib/siteSettingsCache';

/**
 * Single shared source of truth for every row in public.site_settings.
 *
 * Background (see docs/ROOT_CAUSE_PERFORMANCE_REPORT.md §7):
 *   Six hooks (useSettings.ts x5, useAnnouncementBar, useThemeSettings,
 *   useMetaTrackingConfig, CartContext) were each firing their own
 *   `SELECT ... FROM site_settings WHERE key = '<x>'` query with a distinct
 *   React Query key. On the throttled cold profile that produced 11 parallel
 *   REST calls at 3.7–3.8 s each — competing with the Hero-critical
 *   /rest/v1/banners and /rest/v1/categories for Supabase concurrency.
 *
 * This hook fetches every row once and each consumer derives its slice via
 * TanStack Query's `select` option, so a single network request feeds all
 * downstream hooks (Header theme, announcement bar, shipping rates, site
 * info, advance payment, payment gateway, order limit, meta tracking, single
 * quantity mode). React Query dedupes by query key across subscribers, so
 * re-mounting a page never issues a second request.
 */

export type SiteSettingsMap = Record<string, unknown>;

const KEY = ['site-settings-all'] as const;

// Config-style data changes rarely; keep it warm across route changes.
const STALE_MS = 5 * 60_000;
const GC_MS = 30 * 60_000;

async function fetchSiteSettingRows(): Promise<Array<{ key: string; value: Json }>> {
  const { data, error } = await supabase
    .from('site_settings')
    .select('key, value')
    .not('key', 'in', '(meta_tracking_secrets)');

  if (error) throw error;
  return (data ?? []) as Array<{ key: string; value: Json }>;
}

async function fetchAllSiteSettings(): Promise<SiteSettingsMap> {
  const rows = await viaBoot('site_settings', fetchSiteSettingRows);
  const map: SiteSettingsMap = {};
  for (const row of rows) {
    map[row.key] = row.value;
  }
  rememberSiteSettings(map);
  return map;
}

/**
 * Base hook — every derived hook goes through this, so only ONE network
 * request is ever in-flight per app session.
 */
export function useSiteSettingsAll<TData = SiteSettingsMap>(
  options?: Omit<UseQueryOptions<SiteSettingsMap, Error, TData>, 'queryKey' | 'queryFn'>,
) {
  return useQuery<SiteSettingsMap, Error, TData>({
    queryKey: KEY,
    queryFn: fetchAllSiteSettings,
    staleTime: STALE_MS,
    gcTime: GC_MS,
    refetchOnWindowFocus: false,
    ...options,
  });
}

/**
 * Convenience selector — reads one key and applies a fallback when the row is
 * absent. Preserves the (default → parse) semantics each legacy hook had.
 */
export function useSiteSetting<T>(
  key: string,
  fallback: T,
  transform?: (raw: unknown) => T,
  options?: { staleTime?: number },
) {
  return useSiteSettingsAll<T>({
    ...(options ?? {}),
    select: (map) => {
      const raw = map[key];
      if (raw == null) return fallback;
      return transform ? transform(raw) : (raw as T);
    },
  });
}

/**
 * Imperative accessor for mutations (announcement bar update, theme update,
 * etc.) — invalidates the single shared cache so every subscriber refetches
 * exactly once.
 */
export function useInvalidateSiteSettings() {
  const qc = useQueryClient();
  return useCallback(() => qc.invalidateQueries({ queryKey: KEY }), [qc]);
}

export const SITE_SETTINGS_QUERY_KEY = KEY;
