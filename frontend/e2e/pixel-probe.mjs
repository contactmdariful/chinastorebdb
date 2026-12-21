/**
 * What the live storefront sends to Meta, without sending anything: the Pixel's facebook.com/tr hits
 * and our /functions/v1/meta-capi calls are intercepted and answered locally. Lists every outside
 * host the pages contact. Opens home → product → "Buy Now" (checkout opens) → fills the form (no submit).
 *   BASE=https://chinastorebdb.com node e2e/pixel-probe.mjs
 */
import { chromium } from 'playwright';

const BASE = process.env.BASE || 'https://chinastorebdb.com';
const origin = new URL(BASE).origin;
const browser = await chromium.launch({ args: ['--disable-blink-features=AutomationControlled'] });
const ctx = await browser.newContext({ userAgent: 'Mozilla/5.0 (Linux; Android 14; SM-A546E) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0.0.0 Mobile Safari/537.36', viewport: { width: 390, height: 844 }, isMobile: true, hasTouch: true, locale: 'bn-BD', timezoneId: 'Asia/Dhaka' });
const hosts = new Map();
const pixel = [];
const capi = [];
await ctx.route('**/*', async (route) => {
  const u = new URL(route.request().url());
  if (u.origin !== origin) hosts.set(u.host, (hosts.get(u.host) || 0) + 1);
  if (/facebook\.com$/.test(u.hostname) && u.pathname.startsWith('/tr')) {
    const q = Object.fromEntries(u.searchParams);
    let body = route.request().postData() || '';
    if (body) for (const [k, v] of new URLSearchParams(body)) q[k] = v;
    pixel.push({ ev: q.ev, eid: q.eid, ud: Object.keys(q).filter((k) => k.startsWith('ud[')).join(',') });
    return route.fulfill({ status: 200, contentType: 'image/gif', body: '' });
  }
  if (u.origin === origin && u.pathname === '/functions/v1/meta-capi') {
    const b = JSON.parse(route.request().postData() || '{}');
    capi.push({ ev: b.event_name, eid: b.event_id, user_data: Object.keys(b.user_data || {}).join(','), matching: Object.keys(b.matching_fields || b.hashed_matching || {}).join(',') });
    return route.fulfill({ status: 202, contentType: 'application/json', body: '{"success":true,"queued":true}' });
  }
  if (u.origin === origin && /^\/functions\/v1\/(place-order|abandoned-checkout)/.test(u.pathname)) {
    return route.fulfill({ status: 200, contentType: 'application/json', body: '{"success":true}' }); // never touch real data
  }
  return route.continue();
});
await ctx.addInitScript(() => Object.defineProperty(navigator, 'webdriver', { get: () => undefined }));
const tab = await ctx.newPage();
tab.on('request', (r) => { if (/facebook\.(com|net)/.test(r.url())) console.log('FB REQ', r.method(), r.url().slice(0, 160)); });
tab.on('console', (m) => { if (/meta|pixel|fbq/i.test(m.text())) console.log('CONSOLE', m.type(), m.text().slice(0, 200)); });
const step = async (s, fn) => { await fn(); await tab.waitForTimeout(6000); console.log(`STEP ${s}: pixel=${pixel.length} capi=${capi.length}`); };

console.log('TRACE', (await (await fetch(BASE + '/cdn-cgi/trace')).text()).split('\n').filter((l) => /^(h|loc|ip)=/.test(l)).join(' '));
await step('home', () => tab.goto(BASE + '/', { waitUntil: 'networkidle' }));
await step('scroll (consent / deferred pixel)', () => tab.mouse.wheel(0, 1500));
const prods = await (await fetch(`${BASE}/rest/v1/products?select=slug&is_active=eq.true&order=created_at.desc&limit=5`, { headers: { apikey: 'x' } })).json();
await step('product', () => tab.goto(`${BASE}/product/${prods[0].slug}`, { waitUntil: 'networkidle' }));
await step('Buy Now', async () => { await tab.getByRole('button', { name: 'এখনই অর্ডার করুন' }).first().click(); });
await step('fill form', async () => {
  const f = tab.locator('#product-checkout-form');
  await f.locator('input[name="name"]').fill('Probe Test');
  await f.locator('input[name="phone"]').fill('01700000000');
  await f.locator('input[name="address"]').fill('Mirpur 10, Dhaka');
  await tab.locator('#shipping-zone button').first().click();
});
console.log('FBQ STATE', await tab.evaluate(() => JSON.stringify({ state: (() => { try { return window.fbq.getState?.(); } catch (e) { return String(e); } })(), fbq: typeof window.fbq, loaded: window.fbq?.loaded, version: window.fbq?.version, queue: window.fbq?.queue?.length, pixels: Object.keys(window.fbq?.instance?.pixelsByID || {}), early: window.__zbMetaEarly || null, pixelOff: localStorage.getItem('zb_meta_pixel_off'), consent: Object.keys(localStorage).filter((k) => /consent|meta|zb_/i.test(k)) })));
for (const p of pixel) console.log(`PIXEL ${p.ev} id=${p.eid} matching=[${p.ud}]`);
for (const c of capi) console.log(`CAPI  ${c.ev} id=${c.eid} user_data=[${c.user_data}] matching=[${c.matching}]`);
for (const [h, n] of hosts) console.log(`OUTSIDE HOST ${h} (${n} requests)`);
await browser.close();
