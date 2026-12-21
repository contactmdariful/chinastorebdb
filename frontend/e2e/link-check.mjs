/**
 * Crawls the live storefront in Chromium: starts at the home page and sitemap.xml, follows every
 * internal link (menus, footer, product cards, policy pages), and reports pages that show the 404
 * page, throw errors, or have failing API calls or images. Outside hosts are blocked in the browser
 * (no Pixel); outside links found on pages are listed and checked with a plain request.
 *   BASE=https://chinastorebdb.com MAX=400 node e2e/link-check.mjs
 */
import { chromium } from 'playwright';

const BASE = process.env.BASE || 'https://chinastorebdb.com';
const MAX = Number(process.env.MAX || 400);
const origin = new URL(BASE).origin;
const norm = (href) => {
  try {
    const u = new URL(href, BASE);
    if (u.origin !== origin) return null;
    if (/^\/(rest|auth|functions|storage)\/v1\//.test(u.pathname) || u.pathname.startsWith('/admin') || /\.(xml|png|jpe?g|webp|svg|ico|js|css|txt)$/i.test(u.pathname)) return null;
    return u.pathname.replace(/\/+$/, '') || '/';
  } catch { return null; }
};

const queue = ['/'];
const seen = new Set(queue);
const sm = await (await fetch(`${BASE}/sitemap.xml`)).text();
for (const m of sm.matchAll(/<loc>([^<]+)<\/loc>/g)) { const p = norm(m[1]); if (p && !seen.has(p)) { seen.add(p); queue.push(p); } }
console.log(`sitemap: ${seen.size - 1} urls`);

const external = new Map();
const browser = await chromium.launch();
const ctx = await browser.newContext({ viewport: { width: 1366, height: 860 } });
await ctx.route((url) => new URL(url).origin !== origin, (r) => r.abort());
// meta-capi never leaves: answered here so audit visits never reach Meta as real traffic
await ctx.route((url) => new URL(url).pathname === '/functions/v1/meta-capi', (r) => r.fulfill({ status: 202, contentType: 'application/json', body: '{"success":true,"queued":true}' }));
const tab = await ctx.newPage();
let cur;
tab.on('pageerror', (e) => cur?.errors.push(String(e.message || e).slice(0, 200)));
tab.on('response', (r) => { if (r.url().startsWith(origin) && r.status() >= 400) cur?.failed.push(`${r.status()} ${new URL(r.url()).pathname}`); });

const bad = [];
let n = 0;
while (queue.length && n < MAX) {
  const path = queue.shift();
  n++;
  cur = { path, errors: [], failed: [] };
  let status = 0;
  try {
    const res = await tab.goto(`${BASE}${path}`, { waitUntil: 'networkidle', timeout: 45_000 });
    status = res?.status() ?? 0;
  } catch (e) { cur.errors.push(`navigation: ${String(e.message).slice(0, 120)}`); }
  await tab.waitForTimeout(400);
  const notFound = await tab.evaluate(() => /Oops! Page not found/.test(document.body?.innerText || '')).catch(() => false);
  const empty = await tab.evaluate(() => (document.body?.innerText || '').trim().length < 30).catch(() => true);
  const links = await tab.$$eval('a[href]', (as) => as.map((a) => a.getAttribute('href'))).catch(() => []);
  for (const h of links) {
    if (!h || h.startsWith('#') || h.startsWith('javascript:')) continue;
    if (/^(mailto|tel|sms|whatsapp):/i.test(h)) continue;
    const p = norm(h);
    if (p) { if (!seen.has(p)) { seen.add(p); queue.push(p); } }
    else if (/^https?:/i.test(h) && !h.startsWith(origin)) external.set(h, path);
  }
  const problem = (path !== '/no-such-page' && notFound) || empty || cur.errors.length || cur.failed.length || status >= 400;
  if (problem) bad.push({ ...cur, status, notFound, empty });
  console.log(`${problem ? 'BAD' : 'ok '} ${status} ${path}${notFound ? ' [404 PAGE]' : ''}${empty ? ' [EMPTY]' : ''}${cur.failed.length ? ' failed=' + cur.failed.slice(0, 3).join(',') : ''}${cur.errors.length ? ' err=' + cur.errors[0] : ''}`);
}
await browser.close();

console.log(`\nINTERNAL: ${n} pages opened, ${bad.length} with problems, ${queue.length} not opened (limit ${MAX})`);
console.log(`EXTERNAL: ${external.size} outside links`);
for (const [url, from] of external) {
  let code = 0;
  try { code = (await fetch(url, { method: 'GET', redirect: 'follow', signal: AbortSignal.timeout(15000) })).status; } catch { code = 0; }
  console.log(`EXT ${code >= 200 && code < 400 ? 'ok ' : 'BAD'} ${code} ${url}  (on ${from})`);
}
process.exit(0);
