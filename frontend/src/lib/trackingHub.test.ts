import { beforeEach, describe, expect, it, vi } from 'vitest';
import {
  TIKTOK_EVENT, TRACKING_HUB_DEFAULTS, eventIdFor, ga4Params, isAdsId, isAdsLabel, isGa4Id, isGtmId, isLiveHost, isTiktokId,
  mergeTrackingHub, tiktokParams,
} from './trackingHub';
import { captureAttribution, getAttribution, readAttributionParams } from './attribution';

vi.mock('@/integrations/supabase/client', () => ({ supabase: { functions: { invoke: vi.fn(() => Promise.resolve({})) } } }));

describe('tracking hub config', () => {
  it('is completely off by default', () => {
    const c = mergeTrackingHub(undefined);
    expect(c).toEqual(TRACKING_HUB_DEFAULTS);
    expect([c.ga4.enabled, c.google_ads.enabled, c.tiktok.enabled, c.gtm.enabled, c.utm.enabled]).toEqual([false, false, false, false, false]);
  });
  it('keeps saved values and ignores junk shapes', () => {
    const c = mergeTrackingHub({ ga4: { enabled: true, measurement_id: ' G-ABC123XYZ ' }, tiktok: 'x', gtm: { enabled: 'yes' } });
    expect(c.ga4).toEqual({ enabled: true, measurement_id: 'G-ABC123XYZ' });
    expect(c.tiktok).toEqual(TRACKING_HUB_DEFAULTS.tiktok);
    expect(c.gtm.enabled).toBe(false);
  });
  it('validates ids', () => {
    expect(isGa4Id('G-ABC123XYZ9')).toBe(true);
    expect(isGa4Id('UA-123')).toBe(false);
    expect(isAdsId('AW-123456789')).toBe(true);
    expect(isAdsId('123456789')).toBe(false);
    expect(isAdsLabel('AbC-D_efG-h12')).toBe(true);
    expect(isAdsLabel('a b')).toBe(false);
    expect(isTiktokId('CABC123XYZ99')).toBe(true);
    expect(isTiktokId('abc')).toBe(false);
    expect(isGtmId('GTM-ABC123')).toBe(true);
    expect(isGtmId('GTM-')).toBe(false);
  });
});

describe('where it may run', () => {
  it('only on the live https site', () => {
    expect(isLiveHost('zabely.com', 'https:')).toBe(true);
    expect(isLiveHost('www.zabely.com', 'https:')).toBe(true);
    expect(isLiveHost('zabely.com', 'http:')).toBe(false);
    expect(isLiveHost('localhost', 'https:')).toBe(false);
    expect(isLiveHost('127.0.0.1', 'https:')).toBe(false);
    expect(isLiveHost('staging.zabely.com', 'https:')).toBe(false);
    expect(isLiveHost('preview-abc.zabely.com', 'https:')).toBe(false);
  });
});

describe('event shapes', () => {
  const p = { value: 2999.456, items: [{ id: 'p1', name: 'Stool', price: 1499.5, quantity: 2 }], order_id: 'o-1' };
  it('GA4', () => {
    expect(ga4Params('purchase', p)).toEqual({ currency: 'BDT', value: 2999.46, transaction_id: 'o-1', items: [{ item_id: 'p1', item_name: 'Stool', price: 1499.5, quantity: 2 }] });
    expect(ga4Params('add_to_cart', p)).not.toHaveProperty('transaction_id');
    expect(ga4Params('search', { search_string: 'stool' })).toEqual({ search_term: 'stool' });
  });
  it('TikTok', () => {
    expect(TIKTOK_EVENT.purchase).toBe('CompletePayment');
    expect(tiktokParams('view_item', p)).toEqual({
      content_type: 'product', currency: 'BDT', value: 2999.46, contents: [{ content_id: 'p1', content_name: 'Stool', quantity: 2, price: 1499.5 }],
    });
    expect(tiktokParams('search', { search_string: 'x' })).toEqual({ query: 'x' });
  });
  it('purchase id is stable so a pixel and the server copy dedupe', () => {
    expect(eventIdFor('purchase', p)).toBe('purchase-o-1');
    expect(eventIdFor('add_to_cart', p)).toBeUndefined();
    expect(eventIdFor('add_to_cart', { event_id: 'x' })).toBe('x');
  });
});

describe('campaign tags', () => {
  beforeEach(() => localStorage.clear());
  it('reads utm and click ids only', () => {
    expect(readAttributionParams('?utm_source=tiktok&utm_campaign=eid&ttclid=T1&fbclid=F1&x=1')).toEqual({ utm_source: 'tiktok', utm_campaign: 'eid', ttclid: 'T1' });
    expect(readAttributionParams('?x=1')).toBeNull();
  });
  it('last tagged visit wins, untagged visits keep it, it expires after 30 days', () => {
    captureAttribution('?utm_source=google&gclid=G1', 1000);
    expect(captureAttribution('', 2000)).toMatchObject({ utm_source: 'google', gclid: 'G1' });
    captureAttribution('?utm_source=tiktok', 3000);
    expect(getAttribution(4000)).toMatchObject({ utm_source: 'tiktok' });
    expect(getAttribution(4000)?.gclid).toBeUndefined();
    expect(getAttribution(3000 + 31 * 24 * 60 * 60_000)).toBeNull();
  });
});
