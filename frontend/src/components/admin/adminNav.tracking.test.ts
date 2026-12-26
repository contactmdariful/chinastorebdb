import { describe, expect, it } from 'vitest';
import { ADMIN_NAV, isNavItemActive } from './adminNav';
import { TRACKING_TABS, withSection } from './settings/tracking/sections';
import { TRACKING_HUB_DEFAULTS, mergeTrackingHub } from '@/lib/trackingHub';

const marketing = ADMIN_NAV.find((g) => g.key === 'marketing')!.items!;

describe('Marketing menu: one page per tool', () => {
  it('has a page for Meta, Google (GA4, Ads, Tag Manager), TikTok and campaign tags', () => {
    const titles = marketing.map((i) => i.title);
    for (const t of ['Meta Pixel & CAPI', 'Meta events', 'Google Analytics 4', 'Google Ads', 'Google Tag Manager', 'TikTok Pixel & API', 'Campaign tags (UTM)', 'Microsoft Clarity']) {
      expect(titles).toContain(t);
    }
    expect(titles).not.toContain('Tracking hub');
  });

  it('every tracking tab has exactly one menu entry and the menu entry opens that tab', () => {
    for (const tab of Object.keys(TRACKING_TABS)) {
      const items = marketing.filter((i) => i.url === `/admin/settings?tab=${tab}`);
      expect(items, tab).toHaveLength(1);
      expect(items[0].perm).toBe('settings.view');
      expect(isNavItemActive(items[0].url, '/admin/settings', `?tab=${tab}`, marketing)).toBe(true);
    }
  });

  it('only the open page is highlighted', () => {
    const active = marketing.filter((i) => isNavItemActive(i.url, '/admin/settings', '?tab=tiktok', marketing));
    expect(active.map((i) => i.title)).toEqual(['TikTok Pixel & API']);
  });

  it('groups the items under Meta, Google, TikTok and Other headings', () => {
    expect(marketing.filter((i) => i.section).map((i) => i.section)).toEqual(['Meta', 'Google', 'TikTok', 'Other']);
  });
});

describe('saving one tracking page', () => {
  it('changes only its own section', () => {
    const latest = mergeTrackingHub({
      ga4: { enabled: true, measurement_id: 'G-ABC123XYZ' },
      tiktok: { enabled: true, pixel_id: 'C1234567890ABC', events_api: true },
    });
    const next = withSection(latest, 'gtm', { enabled: true, container_id: 'GTM-ABCD12' });
    expect(next.gtm).toEqual({ enabled: true, container_id: 'GTM-ABCD12' });
    expect(next.ga4).toEqual(latest.ga4);
    expect(next.tiktok).toEqual(latest.tiktok);
    expect(next.google_ads).toEqual(TRACKING_HUB_DEFAULTS.google_ads);
    expect(next.utm).toEqual(TRACKING_HUB_DEFAULTS.utm);
  });
});

describe('Banners belong to the Online Store (they are the homepage hero)', () => {
  it('is under Online Store, right after Homepage, and not under Marketing', () => {
    const store = ADMIN_NAV.find((g) => g.key === 'store')!.items!.map((i) => i.title);
    expect(store.indexOf('Banners')).toBe(store.indexOf('Homepage') + 1);
    expect(marketing.map((i) => i.title)).not.toContain('Banners');
  });
});
