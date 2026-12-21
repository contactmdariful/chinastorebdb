import { useSiteSetting } from './useSiteSettingsAll';
import type { MetaTrackingPublicConfig } from '@/lib/metaPixel';

/**
 * Derives public Meta tracking config from the single shared site_settings
 * query. NEVER returns the access token — that stays server-side only.
 *
 * See docs/ROOT_CAUSE_PERFORMANCE_REPORT.md §7 — this replaces one of the
 * duplicate cold-start REST calls with a select over the shared cache.
 */
export const useMetaTrackingConfig = () =>
  useSiteSetting<MetaTrackingPublicConfig | null>('meta_tracking_config', null, (raw) => {
    const r = raw as Record<string, any>;
    return {
      pixel_id: r.pixel_id || '',
      browser_pixel_enabled: r.browser_pixel_enabled ?? false,
      server_capi_enabled: r.server_capi_enabled ?? false,
      debug_enabled: r.debug_enabled ?? false,
      phase2_enabled: r.phase2_enabled === true,
      site_url: r.site_url || '',
    };
  });
