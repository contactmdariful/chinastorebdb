/**
 * Ad landing as Meta sends it: a phone in the Facebook in-app browser opens the product link with
 * fbclid + UTM. Nothing reaches Meta: facebook.com/tr hits and our /functions/v1/meta-capi calls are
 * answered locally and only recorded. Orders and abandoned checkouts are never sent.
 * For each visit it prints which events the page tried to send, when, and with which page URL.
 *   BASE=https://chinastorebdb.com node e2e/landing-probe.mjs
 */
import { chromium } from 'playwright';

const BASE = process.env.BASE || 'https://chinastorebdb.com';
const origin = new URL(BASE).origin;
const PATH = '/product/zabely-luxesteel-shoe-organizer-rack';
const FB_UA = 'Mozilla/5.0 (Linux; Android 14; SM-A546E Build/UP1A.231005.007; wv) AppleWebKit/537.36 (KHTML, like Gecko) Version/4.0 Chrome/131.0.6778.135 Mobile Safari/537.36 [FB_IAB/FB4A;FBAV/489.0.0.53.79;]';
const browser = await chromium.launch();

async function visit(label, { slow = false, touchAt = null, stayMs = 10_000, checkout = null } = {}) {
  const ctx = await browser.newContext({ userAgent: FB_UA, viewport: { width: 390, height: 844 }, isMobile: true, hasTouch: true, locale: 'bn-BD', timezoneId: 'Asia/Dhaka' });
  const t0 = Date.now();
  const log = [];
  const at = () => Date.now() - t0;
  await ctx.route('**/*', async (route) => {
    const req = route.request();
    const u = new URL(req.url());
    if (/facebook\.com$/.test(u.hostname) && u.pathname.startsWith('/tr')) {
      const q = Object.fromEntries(u.searchParams);
      for (const [k, v] of new URLSearchParams(req.postData() || '')) q[k] = v;
      log.push(`${at()}ms pixel ${q.ev} url=${(q.dl || '').replace(origin, '').slice(0, 70)} fbc=${q.fbc ? 'y' : 'n'}`);
      return route.fulfill({ status: 200, contentType: 'image/gif', body: '' });
    }
    if (/(^|\.)facebook\.com$/.test(u.hostname)) return route.fulfill({ status: 204, body: '' }); // nothing else reaches Meta either
    if (u.origin === origin && u.pathname === '/functions/v1/meta-capi') {
      const b = JSON.parse(req.postData() || '{}');
      log.push(`${at()}ms capi ${b.event_name} url=${String(b.event_source_url || '').replace(origin, '').slice(0, 70)} ids=${Object.keys(b.user_data || {}).join(',')}`);
      return route.fulfill({ status: 202, contentType: 'application/json', body: '{"success":true,"queued":true}' });
    }
    if (u.origin === origin && u.pathname === '/functions/v1/place-order') {
      const b = JSON.parse(req.postData() || '{}');
      log.push(`${at()}ms PLACE-ORDER sent (intercepted) phone=${b.phone} zone=${b.shipping_zone || b.shippingZone} fbc=${b.fbc ? 'y' : 'n'} fbp=${b.fbp ? 'y' : 'n'}`);
      return route.fulfill({ status: 500, contentType: 'application/json', body: '{"success":false,"message":"probe"}' });
    }
    if (u.origin === origin && /^\/functions\/v1\/(place-order|abandoned-checkout|track)/.test(u.pathname)) {
      return route.fulfill({ status: 200, contentType: 'application/json', body: '{"success":true}' });
    }
    if (u.hostname.endsWith('facebook.net') && u.pathname.endsWith('fbevents.js')) log.push(`${at()}ms fbevents.js requested`);
    if (u.origin === origin && u.pathname === '/cdn-cgi/trace') {
      const s = Date.now();
      const r = await route.fetch();
      log.push(`${at()}ms trace answered in ${Date.now() - s}ms`);
      return route.fulfill({ response: r });
    }
    return route.continue();
  });
  const tab = await ctx.newPage();
  if (slow) {
    const cdp = await ctx.newCDPSession(tab);
    await cdp.send('Network.emulateNetworkConditions', { offline: false, latency: 400, downloadThroughput: (400 * 1024) / 8, uploadThroughput: (400 * 1024) / 8 });
  }
  const url = `${BASE}${PATH}?utm_source=facebook&utm_campaign=test_dec&utm_content=v_probe&fbclid=IwZXh0bgNhZW0BMABhZGlkAasProbe${Date.now()}`;
  await tab.goto(url, { waitUntil: 'commit', timeout: 60_000 });
  if (touchAt !== null) {
    await tab.waitForTimeout(touchAt);
    await tab.mouse.wheel(0, 300).catch(() => {});
    await tab.touchscreen.tap(200, 700).catch(() => {});
    log.push(`${at()}ms visitor touched/scrolled`);
  }
  if (checkout) {
    try {
      await tab.locator('[data-order-source="sticky_bar"]').first().click({ timeout: 20_000 });
      log.push(`${at()}ms order form opened`);
      await tab.getByPlaceholder('আপনার নাম লিখুন').fill('প্রোব টেস্ট');
      await tab.getByPlaceholder('01XXXXXXXXX').fill(checkout);
      await tab.getByPlaceholder('বাসা, রোড, এলাকা, জেলা').fill('বাসা ১২, রোড ৩, মিরপুর, ঢাকা');
      await tab.getByRole('radio', { name: 'ঢাকার ভিতরে' }).click();
      const btn = tab.getByRole('button', { name: /অর্ডার কনফার্ম করুন/ });
      const box = await btn.boundingBox();
      const top = await tab.evaluate(({ x, y }) => { const e = document.elementFromPoint(x, y); return e?.closest('button')?.textContent?.slice(0, 30) || e?.tagName + '.' + String(e?.className).slice(0, 60); }, { x: box.x + box.width / 2, y: box.y + box.height / 2 });
      log.push(`${at()}ms submit button at y=${Math.round(box.y)}..${Math.round(box.y + box.height)} of 844; topmost element there: ${top}`);
      await tab.touchscreen.tap(box.x + box.width / 2, box.y + box.height / 2);
      await tab.waitForTimeout(4000);
      const shown = await tab.locator('[role="alert"], [data-sonner-toast]').allInnerTexts().catch(() => []);
      log.push(`${at()}ms after tap, messages: ${shown.join(' / ').slice(0, 200) || '(none)'}`);
    } catch (e) { log.push(`${at()}ms checkout step failed: ${String(e.message).split('\n')[0].slice(0, 200)}`); }
  }
  await tab.waitForTimeout(Math.max(0, stayMs - at()));
  const queued = await tab.evaluate(() => (window.fbq?.queue || []).map((a) => `${a[0]}:${a[1]}`).join(' ')).catch(() => '?');
  const lcp = await tab.evaluate(() => new Promise((r) => { setTimeout(() => r(0), 500); new PerformanceObserver((l) => r(Math.round(l.getEntries().at(-1)?.startTime || 0))).observe({ type: 'largest-contentful-paint', buffered: true }); })).catch(() => 0);
  console.log(`\n=== ${label} (left after ${stayMs / 1000}s, LCP ${lcp}ms)`);
  for (const l of log) console.log('  ' + l);
  console.log(`  still waiting in fbq queue when the visitor left: ${queued || '(none)'}`);
  await ctx.close();
}

await visit('A: fast network, never touches, leaves at 8 s', { stayMs: 8000 });
await visit('B: fast network, scrolls at 2 s', { touchAt: 2000, stayMs: 10_000 });
await visit('C: slow 3G, scrolls at 4 s', { slow: true, touchAt: 4000, stayMs: 20_000 });
await visit('D: slow 3G, never touches, leaves at 12 s', { slow: true, stayMs: 12_000 });
await visit('E: order form, phone 01XXXXXXXXX', { touchAt: 1500, stayMs: 3000, checkout: '01712345678' });
await visit('F: order form, phone +880 with spaces', { touchAt: 1500, stayMs: 3000, checkout: '+880 1712-345678' });
await visit('G: order form, Bangla digits', { touchAt: 1500, stayMs: 3000, checkout: '০১৭১২৩৪৫৬৭৮' });
await browser.close();
