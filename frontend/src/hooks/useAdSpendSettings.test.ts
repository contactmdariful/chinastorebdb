import { describe, expect, it } from 'vitest';
import { AD_SPEND_SETTINGS_URL, URL_PARAMS, fxOf, type AdSpendSettings } from './useAdSpendSettings';
import { ADMIN_NAV } from '@/components/admin/adminNav';

const s = (over: Partial<AdSpendSettings>): AdSpendSettings => ({ has_token: true, account_id: '1', account_name: null, currency: 'USD', last_sync_at: null, last_error: null, fx_rate: null, ...over });

describe('ad spend settings', () => {
  it('uses 1 for a taka account, the saved rate for a foreign one, and null when the rate is missing', () => {
    expect(fxOf(s({ currency: 'BDT' }))).toBe(1);
    expect(fxOf(s({ currency: null }))).toBe(1);
    expect(fxOf(s({ currency: 'USD', fx_rate: 135 }))).toBe(135);
    expect(fxOf(s({ currency: 'USD', fx_rate: null }))).toBeNull();
    expect(fxOf(undefined)).toBe(1);
  });

  it('the settings link opens a page that exists in the menu (Marketing → Meta Pixel & CAPI)', () => {
    const items = ADMIN_NAV.find((g) => g.key === 'marketing')!.items!;
    expect(items.some((i) => i.url === AD_SPEND_SETTINGS_URL)).toBe(true);
  });

  it('the ad link tags carry the ids the reports match on', () => {
    for (const k of ['campaign_id', 'adset_id', 'ad_id', 'utm_content']) expect(URL_PARAMS).toContain(k);
  });
});
