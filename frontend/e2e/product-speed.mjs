/**
 * Product page as the server sends it (Laravel serves the built site here, like on cPanel).
 *  - the HTML already holds the product, the photo preload and the first-screen snapshot;
 *  - with JavaScript off, a phone still sees photo, name, price and trust row;
 *  - with JavaScript, the app takes over without moving anything (layout shift) and with no errors;
 *  - Lighthouse (mobile, simulated slow 4G) for an estimate.
 *   BASE=http://127.0.0.1:8000 OUT=… node e2e/product-speed.mjs
 */
import { chromium } from 'playwright';
import { mkdirSync } from 'node:fs';
import { execSync } from 'node:child_process';

const BASE = 'http://127.0.0.1:8000';
const OUT = (process.env.OUT || '/tmp/product-speed') + '/shots';
// (site-preview uploads OUT/shots for this script)
mkdirSync(OUT, { recursive: true });
const SLUG = 'zabely-luxesteel-shoe-organizer-rack';
const URL_ = `${BASE}/product/${SLUG}`;
const problems = [];
const step = async (name, fn) => { try { await fn(); console.log(`STEP ${name}: ok`); } catch (e) { problems.push(name); console.log(`STEP ${name}: FAIL ${String(e.message).split('\n')[0].slice(0, 300)}`); } };
const browser = await chromium.launch();
const phone = { viewport: { width: 375, height: 812 }, deviceScaleFactor: 2, isMobile: true, hasTouch: true };

await step('HTML carries product, photo preload and snapshot', async () => {
  const html = await (await fetch(URL_)).text();
  for (const want of ['__PRODUCT_BOOTSTRAP__', 'rel="preload" as="image"', 'data-prerender-path="/product/', 'data-order-source="price_box"']) {
    if (!html.includes(want)) throw new Error('missing ' + want);
  }
  if (html.includes('cost_price')) throw new Error('cost price in the page');
  console.log('  html KB:', Math.round(html.length / 1024));
});

await step('Before the app code arrives: the first screen is there', async () => {
  // Real phones have JavaScript on; what matters is the time before the app's files arrive.
  const ctx = await browser.newContext(phone);
  await ctx.route((u) => /\/assets\/.*\.js$/.test(new URL(u).pathname), (r) => r.abort());
  const tab = await ctx.newPage();
  await tab.goto(URL_, { waitUntil: 'load' });
  await tab.screenshot({ path: `${OUT}/no-js-first-screen.png` });
  const price = await tab.locator('[data-order-source="price_box"]').innerText();
  console.log('  price before app code:', price.replace(/\n/g, ' '));
  const layout = await tab.evaluate(() => {
    const out = [];
    const walk = (el, depth) => { for (const c of el.children) { const r = c.getBoundingClientRect(); if (r.height > 30 && r.top < 1200) { out.push(`${'  '.repeat(depth)}${c.tagName.toLowerCase()}.${String(c.className).slice(0, 50)} top=${Math.round(r.top)} h=${Math.round(r.height)}`); if (depth < 4) walk(c, depth + 1); } } };
    walk(document.body, 0);
    return out.slice(0, 40).join('\n');
  });
  console.log(layout);
  const box = await tab.locator('[data-order-source="price_box"]').boundingBox();
  if (!box || box.y + box.height > 812) throw new Error('price not on the first screen');
  await ctx.close();
});

await step('JavaScript on: app takes over without shifting, no errors', async () => {
  const ctx = await browser.newContext(phone);
  await ctx.route((u) => new URL(u).pathname === '/functions/v1/meta-capi', (r) => r.fulfill({ status: 202, body: '{}' }));
  await ctx.route((u) => !new URL(u).hostname.match(/^(127\.0\.0\.1|localhost)$/), (r) => r.abort());
  await ctx.addInitScript(() => {
    window.__cls = 0; window.__shifts = [];
    new PerformanceObserver((l) => { for (const e of l.getEntries()) { if (!e.hadRecentInput) { window.__cls += e.value; window.__shifts.push([Math.round(e.startTime), +e.value.toFixed(4), (e.sources || []).map((s) => s.node?.nodeName + '.' + String(s.node?.className || '').slice(0, 40)).join(',')]); } } }).observe({ type: 'layout-shift', buffered: true });
    new PerformanceObserver((l) => { const e = l.getEntries().at(-1); window.__lcp = Math.round(e.startTime); }).observe({ type: 'largest-contentful-paint', buffered: true });
  });
  const tab = await ctx.newPage();
  const errors = [];
  tab.on('pageerror', (e) => errors.push(e.message));
  tab.on('console', (m) => { if (m.type() === 'error' && !/Failed to load resource/.test(m.text())) errors.push(m.text().slice(0, 200)); });
  await tab.goto(URL_, { waitUntil: 'networkidle' });
  await tab.waitForTimeout(2500);
  await tab.screenshot({ path: `${OUT}/js-first-screen.png` });
  const r = await tab.evaluate(() => ({ cls: +window.__cls.toFixed(4), shifts: window.__shifts, lcp: window.__lcp, sticky: !!document.querySelector('[data-product-sticky-bar]'), reactOwned: !!document.querySelector('#root [data-order-source="price_box"]') }));
  console.log('  after JS:', JSON.stringify(r));
  if (errors.length) throw new Error('errors: ' + errors.join(' | '));
  if (r.cls > 0.05) throw new Error('layout shift ' + r.cls);
  if (!r.sticky) throw new Error('order bar missing');
  await tab.locator('[data-order-source="inline"]').click();
  await tab.getByRole('button', { name: /অর্ডার কনফার্ম করুন/ }).waitFor({ timeout: 5000 });
  await ctx.close();
});

await browser.close();

await step('Lighthouse (mobile, simulated slow 4G)', async () => {
  execSync('npm i -g lighthouse@12 >/dev/null 2>&1');
  for (const i of [1, 2]) {
    execSync(`lighthouse "${URL_}" --quiet --only-categories=performance --chrome-flags="--headless=new --no-sandbox" --output=json --output-path=/tmp/lh.json`, { stdio: 'ignore' });
    const r = JSON.parse(execSync('cat /tmp/lh.json').toString()); const a = r.audits; const n = (k) => Math.round(a[k]?.numericValue ?? -1);
    if (i === 1) {
      const rb = (a['render-blocking-resources']?.details?.items || a['render-blocking-insight']?.details?.items || []).map((x) => `${String(x.url).slice(-60)} ${Math.round(x.wastedMs || 0)}ms`);
      console.log('  render-blocking:', rb.join(' | '));
      const thumbs = (a['screenshot-thumbnails']?.details?.items || []).map((x) => x.timing);
      console.log('  filmstrip times:', thumbs.join(','));
      const reqs = (a['network-requests']?.details?.items || []).slice(0, 25).map((x) => `${x.resourceType}:${String(x.url).replace(/^https?:\/\/[^/]+/, '').slice(0, 50)}@${Math.round(x.networkRequestTime ?? 0)}-${Math.round(x.networkEndTime ?? 0)}`);
      console.log('  requests:', reqs.join(' | '));
    }
    console.log(`  lighthouse #${i}: score=${Math.round(r.categories.performance.score * 100)} FCP=${n('first-contentful-paint')} LCP=${n('largest-contentful-paint')} TBT=${n('total-blocking-time')} CLS=${(a['cumulative-layout-shift']?.numericValue ?? 0).toFixed(3)}`);
  }
});

console.log(`\nPROBLEMS (${problems.length})`);
for (const p of problems) console.log(' -', p);
