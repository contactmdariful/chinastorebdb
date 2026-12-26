import type { TrackingHubConfig } from '@/lib/trackingHub';

/** The Marketing pages that edit one part of the saved `tracking_hub` setting. The storage is unchanged; only the admin screens are split. */
export type TrackingSection = 'ga4' | 'google_ads' | 'gtm' | 'tiktok' | 'utm';

/** Settings tab names, one per page (the sidebar links to ?tab=<name>). */
export const TRACKING_TABS: Record<string, { section: TrackingSection; title: string; description: string }> = {
  'ga4': { section: 'ga4', title: 'Google Analytics 4', description: 'Page views, product views, add to cart, checkout and orders in GA4' },
  'google-ads': { section: 'google_ads', title: 'Google Ads', description: 'Google Ads remarketing tag and shopping events' },
  'gtm': { section: 'gtm', title: 'Google Tag Manager', description: 'Load your GTM container and its data layer on the storefront' },
  'tiktok': { section: 'tiktok', title: 'TikTok Pixel & Events API', description: 'TikTok Pixel in the browser and confirmed-order purchases from the server' },
  'utm': { section: 'utm', title: 'Campaign tags (UTM)', description: 'Remember which ad a visitor came from' },
};

/** Puts one edited section into the latest saved config, leaving every other section exactly as it is. */
export function withSection<K extends TrackingSection>(latest: TrackingHubConfig, key: K, value: TrackingHubConfig[K]): TrackingHubConfig {
  return { ...latest, [key]: value };
}

export const NEVER_RUNS = "It never runs on admin pages or staff browsers, and follows the visitor's cookie choice.";
