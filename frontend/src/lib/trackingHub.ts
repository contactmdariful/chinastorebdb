import { supabase } from '@/integrations/supabase/client';
import { canTrack, onConsentChange } from './consent';
import { isStaffDevice } from './clarity';
import { captureAttribution, getAttribution, tiktokBrowserId } from './attribution';
import { useSiteSetting } from '@/hooks/useSiteSettingsAll';

/**
 * Tracking hub (Admin → Marketing → Tracking hub): Google Analytics 4, Google Ads, TikTok and Google Tag Manager.
 *
 * - Opt-in by ID: nothing loads until the switch is on AND a valid ID is saved. With the default settings no script,
 *   cookie or request is added to the site.
 * - Ad scripts (Google Ads, TikTok, GTM) follow the visitor's Advertising choice, GA4 follows Analytics, like Meta.
 * - Never on /admin, on staff browsers, on localhost or on staging/preview hosts.
 * - Meta Pixel / Conversions API live in metaPixel.ts and are NOT touched or wrapped here.
 */

export interface TrackingHubConfig {
  ga4: { enabled: boolean; measurement_id: string };
  google_ads: { enabled: boolean; conversion_id: string; purchase_label: string };
  tiktok: { enabled: boolean; pixel_id: string; events_api: boolean };
  gtm: { enabled: boolean; container_id: string };
  utm: { enabled: boolean };
}
export const TRACKING_HUB_DEFAULTS: TrackingHubConfig = {
  ga4: { enabled: false, measurement_id: '' },
  google_ads: { enabled: false, conversion_id: '', purchase_label: '' },
  tiktok: { enabled: false, pixel_id: '', events_api: false },
  gtm: { enabled: false, container_id: '' },
  utm: { enabled: false },
};

export const isGa4Id = (v: string) => /^G-[A-Z0-9]{6,14}$/.test(v.trim());
export const isAdsId = (v: string) => /^AW-\d{6,12}$/.test(v.trim());
export const isAdsLabel = (v: string) => /^[A-Za-z0-9_-]{6,40}$/.test(v.trim());
export const isTiktokId = (v: string) => /^[A-Z0-9]{10,30}$/.test(v.trim());
export const isGtmId = (v: string) => /^GTM-[A-Z0-9]{4,10}$/.test(v.trim());

const str = (v: unknown) => (typeof v === 'string' ? v.trim() : '');
/** Merges a saved value over the defaults and drops anything that is not the right shape. */
export function mergeTrackingHub(raw: unknown): TrackingHubConfig {
  const r = (raw && typeof raw === 'object' ? raw : {}) as Record<string, Record<string, unknown> | undefined>;
  const d = TRACKING_HUB_DEFAULTS;
  return {
    ga4: { enabled: r.ga4?.enabled === true, measurement_id: str(r.ga4?.measurement_id) || d.ga4.measurement_id },
    google_ads: { enabled: r.google_ads?.enabled === true, conversion_id: str(r.google_ads?.conversion_id), purchase_label: str(r.google_ads?.purchase_label) },
    tiktok: { enabled: r.tiktok?.enabled === true, pixel_id: str(r.tiktok?.pixel_id), events_api: r.tiktok?.events_api === true },
    gtm: { enabled: r.gtm?.enabled === true, container_id: str(r.gtm?.container_id) },
    utm: { enabled: r.utm?.enabled === true },
  };
}
export const useTrackingHubConfig = () =>
  useSiteSetting<TrackingHubConfig>('tracking_hub', TRACKING_HUB_DEFAULTS, mergeTrackingHub);

export type AdEventName = 'view_item' | 'add_to_cart' | 'begin_checkout' | 'purchase' | 'search';
export interface AdItem { id: string; name?: string; price?: number; quantity?: number }
export interface AdPayload {
  value?: number; currency?: string; items?: AdItem[]; search_string?: string;
  order_id?: string; event_id?: string;
  /** Only for purchase: sent hashed by the server to TikTok's Events API. */
  customer?: { phone?: string; email?: string };
}

/* ---------- pure builders (tested) ---------- */

const round = (n: number | undefined) => (typeof n === 'number' && Number.isFinite(n) ? Math.round(n * 100) / 100 : undefined);
const gaItems = (items: AdItem[] = []) => items.map((i) => ({ item_id: i.id, item_name: i.name, price: round(i.price), quantity: i.quantity ?? 1 }));

export function ga4Params(event: AdEventName, p: AdPayload): Record<string, unknown> {
  if (event === 'search') return { search_term: p.search_string };
  const base: Record<string, unknown> = { currency: p.currency ?? 'BDT', value: round(p.value), items: gaItems(p.items) };
  if (event === 'purchase' && p.order_id) base.transaction_id = p.order_id;
  return base;
}

export const TIKTOK_EVENT: Record<AdEventName, string> = {
  view_item: 'ViewContent', add_to_cart: 'AddToCart', begin_checkout: 'InitiateCheckout',
  // Cash on delivery has no online payment step, so the order itself is the conversion.
  purchase: 'CompletePayment', search: 'Search',
};
export function tiktokParams(event: AdEventName, p: AdPayload): Record<string, unknown> {
  if (event === 'search') return { query: p.search_string };
  return {
    content_type: 'product', currency: p.currency ?? 'BDT', value: round(p.value),
    contents: (p.items ?? []).map((i) => ({ content_id: i.id, content_name: i.name, quantity: i.quantity ?? 1, price: round(i.price) })),
  };
}

export function eventIdFor(event: AdEventName, p: AdPayload): string | undefined {
  if (p.event_id) return p.event_id;
  return event === 'purchase' && p.order_id ? `purchase-${p.order_id}` : undefined;
}

/** Staging, preview and local hosts must never feed the real accounts. */
export function isLiveHost(hostname: string, protocol: string): boolean {
  if (protocol !== 'https:') return false;
  const h = hostname.toLowerCase();
  if (h === 'localhost' || h.endsWith('.localhost') || h.endsWith('.test') || /^[\d.]+$/.test(h)) return false;
  return !/(^|[.-])(staging|stage|dev|preview|test|qa|sandbox)([.-]|$)/.test(h);
}

/* ---------- browser side ---------- */

type Vendor = 'ga4' | 'ads' | 'tiktok' | 'gtm';
declare global {
  interface Window {
    dataLayer?: unknown[];
    gtag?: (...a: unknown[]) => void;
    ttq?: {
      load: (id: string) => void; page: () => void; track: (n: string, p?: unknown, o?: unknown) => void;
      grantConsent?: () => void; revokeConsent?: () => void;
    };
    TiktokAnalyticsObject?: string;
    [k: `ga-disable-${string}`]: boolean | undefined;
  }
}

let cfg: TrackingHubConfig = TRACKING_HUB_DEFAULTS;
let settled = false;
let watching = false;
let lastPathname = '';
const active: Record<Vendor, boolean> = { ga4: false, ads: false, tiktok: false, gtm: false };
const pagePath: Record<Vendor, string> = { ga4: '', ads: '', tiktok: '', gtm: '' };
const configured = new Set<string>();
const queue: Array<[AdEventName, AdPayload]> = [];
let tiktokLoaded = '';
let gtagLoaded = false;
let gtmLoaded = '';

const addScript = (src: string, key: string) => {
  if (document.querySelector(`script[data-zb-hub="${key}"]`)) return;
  const s = document.createElement('script');
  s.async = true; s.src = src; s.dataset.zbHub = key;
  document.head.appendChild(s);
};

function ensureGtag(firstId: string) {
  window.dataLayer = window.dataLayer || [];
  if (!window.gtag) {
    window.gtag = function gtag() { // eslint-disable-next-line prefer-rest-params
      (window.dataLayer as unknown[]).push(arguments);
    };
    window.gtag('js', new Date());
  }
  if (!gtagLoaded) { gtagLoaded = true; addScript(`https://www.googletagmanager.com/gtag/js?id=${encodeURIComponent(firstId)}`, 'gtag'); }
}

function ensureGtm(id: string) {
  if (gtmLoaded) return;
  gtmLoaded = id;
  window.dataLayer = window.dataLayer || [];
  window.dataLayer.push({ 'gtm.start': Date.now(), event: 'gtm.js' });
  addScript(`https://www.googletagmanager.com/gtm.js?id=${encodeURIComponent(id)}`, 'gtm');
}

function ensureTiktok(id: string) {
  if (tiktokLoaded) return;
  tiktokLoaded = id;
  const methods = ['page', 'track', 'identify', 'instances', 'debug', 'on', 'off', 'once', 'ready', 'alias', 'group', 'enableCookie', 'disableCookie', 'holdConsent', 'revokeConsent', 'grantConsent'];
  window.TiktokAnalyticsObject = 'ttq';
  const ttq = ((window.ttq as unknown) = (window.ttq as unknown) || []) as Record<string, unknown> & unknown[];
  const defer = (t: Record<string, unknown> & unknown[], name: string) => { t[name] = (...a: unknown[]) => { t.push([name, ...a]); }; };
  for (const m of methods) defer(ttq, m);
  ttq.load = (sdk: string) => {
    ttq._i = ttq._i || {}; (ttq._i as Record<string, unknown[]>)[sdk] = [];
    ttq._t = ttq._t || {}; (ttq._t as Record<string, number>)[sdk] = Date.now();
    addScript(`https://analytics.tiktok.com/i18n/pixel/events.js?sdkid=${encodeURIComponent(sdk)}&lib=ttq`, 'tiktok');
  };
  (ttq.load as (s: string) => void)(id);
}

const validIds = {
  ga4: () => cfg.ga4.enabled && isGa4Id(cfg.ga4.measurement_id),
  ads: () => cfg.google_ads.enabled && isAdsId(cfg.google_ads.conversion_id),
  tiktok: () => cfg.tiktok.enabled && isTiktokId(cfg.tiktok.pixel_id),
  gtm: () => cfg.gtm.enabled && isGtmId(cfg.gtm.container_id),
};
const isAdminPath = (p: string) => /^\/admin(?:\/|$)/.test(p);

/** Call on every route change and whenever the saved setting changes. */
export async function syncTrackingHub(pathname: string, config: TrackingHubConfig) {
  cfg = config;
  lastPathname = pathname;
  const live = isLiveHost(window.location.hostname, window.location.protocol) && !isAdminPath(pathname) && !isStaffDevice();
  const wanted = { ga4: live && validIds.ga4(), ads: live && validIds.ads(), tiktok: live && validIds.tiktok(), gtm: live && validIds.gtm() };
  const anyWanted = wanted.ga4 || wanted.ads || wanted.tiktok || wanted.gtm || (live && cfg.utm.enabled);
  const analytics = anyWanted ? await canTrack('analytics') : false;
  const advertising = anyWanted ? await canTrack('advertising') : false;
  if (pathname !== lastPathname) return; // a newer route change is already running

  if (live && cfg.utm.enabled && analytics) captureAttribution();

  active.ga4 = wanted.ga4 && analytics;
  active.ads = wanted.ads && advertising;
  active.tiktok = wanted.tiktok && advertising;
  active.gtm = wanted.gtm && analytics && advertising;

  const ids: Array<[Vendor, string]> = [['ga4', cfg.ga4.measurement_id], ['ads', cfg.google_ads.conversion_id]];
  const gtagIds = ids.filter(([v]) => active[v]);
  if (gtagIds.length) {
    ensureGtag(gtagIds[0][1]);
    for (const [v, id] of gtagIds) {
      if (configured.has(id)) continue;
      configured.add(id);
      window.gtag?.('config', id, v === 'ga4' ? { send_page_view: false } : {});
    }
  }
  // A visitor who withdrew consent stops being measured at once.
  for (const [v, id] of ids) if (id) window[`ga-disable-${id}`] = !active[v];
  if (active.gtm) ensureGtm(cfg.gtm.container_id);
  if (active.tiktok) {
    ensureTiktok(cfg.tiktok.pixel_id);
    window.ttq?.grantConsent?.();
  } else if (tiktokLoaded) window.ttq?.revokeConsent?.();

  if (active.ga4 && pagePath.ga4 !== pathname) {
    pagePath.ga4 = pathname;
    window.gtag?.('event', 'page_view', { page_path: pathname, page_location: window.location.href, page_title: document.title });
  }
  if (active.gtm && pagePath.gtm !== pathname) {
    pagePath.gtm = pathname;
    window.dataLayer?.push({ event: 'virtual_page_view', page_path: pathname, page_location: window.location.href, page_title: document.title });
  }
  if (active.tiktok && pagePath.tiktok !== pathname) {
    pagePath.tiktok = pathname;
    window.ttq?.page();
  }

  settled = true;
  if (!watching) {
    watching = true;
    onConsentChange(() => { void syncTrackingHub(window.location.pathname, cfg); });
  }
  for (const [e, p] of queue.splice(0)) dispatch(e, p);
}

function dispatch(event: AdEventName, p: AdPayload) {
  const eventId = eventIdFor(event, p);
  if (active.ga4) window.gtag?.('event', event, ga4Params(event, p));
  if (active.ads && event === 'purchase' && isAdsLabel(cfg.google_ads.purchase_label)) {
    window.gtag?.('event', 'conversion', {
      send_to: `${cfg.google_ads.conversion_id}/${cfg.google_ads.purchase_label.trim()}`,
      value: round(p.value), currency: p.currency ?? 'BDT', transaction_id: p.order_id,
    });
  }
  if (active.gtm) {
    window.dataLayer?.push({ ecommerce: null });
    window.dataLayer?.push({ event, ecommerce: ga4Params(event, p) });
  }
  if (active.tiktok) {
    window.ttq?.track(TIKTOK_EVENT[event], tiktokParams(event, p), eventId ? { event_id: eventId } : undefined);
    // Server copy for TikTok's Events API (same event_id, so TikTok counts it once).
    if (cfg.tiktok.events_api) {
      const attr = getAttribution();
      void supabase.functions.invoke('tiktok-events', {
        body: {
          event: TIKTOK_EVENT[event], event_id: eventId, url: window.location.href, referrer: document.referrer || undefined,
          ttclid: attr?.ttclid, ttp: tiktokBrowserId(), params: tiktokParams(event, p), customer: event === 'purchase' ? p.customer : undefined,
        },
      }).catch(() => {});
    }
  }
}

/**
 * Report a shopping event. Safe to call anywhere: does nothing unless an ID is saved and the visitor allows it.
 * Events fired before the settings have loaded wait (up to 20) and are sent once they are known.
 */
export function trackAd(event: AdEventName, payload: AdPayload = {}) {
  try {
    if (!settled) { if (queue.length < 20) queue.push([event, payload]); return; }
    dispatch(event, payload);
  } catch { /* tracking must never break the shop */ }
}

/** Cart lines in the shape the hub wants. */
export const cartAdItems = (items: Array<{ productId: string; productName?: string; price?: number; quantity?: number }>): AdItem[] =>
  items.map((i) => ({ id: i.productId, name: i.productName, price: i.price, quantity: i.quantity }));
