/**
 * Opens every page of the site in Chromium against the preview (vite preview + Laravel) and records what
 * breaks: JavaScript errors, failed API calls, pages that render nothing. Every request to another host
 * is blocked, so nothing (Pixel, fonts, couriers) ever leaves the runner.
 * Storefront pages get screenshots; admin pages only a report (they show customer data).
 *   BASE=http://127.0.0.1:4173 ADMIN_EMAIL=… ADMIN_PASSWORD=… node e2e/site-walk.mjs
 */
import { chromium } from 'playwright';
import fs from 'node:fs';

const BASE = process.env.BASE || 'http://127.0.0.1:4173';
const OUT = process.env.OUT || 'site-walk';
fs.mkdirSync(`${OUT}/shots`, { recursive: true });

const api = async (path) => (await fetch(`${BASE}${path}`, { headers: { apikey: 'public-anon-key' } })).json();
const first = async (table, filter = '') => (await api(`/rest/v1/${table}?select=slug&limit=1${filter}`))?.[0]?.slug;
const product = await first('products', '&is_active=eq.true&order=created_at.desc');
const category = await first('categories', '&is_active=eq.true');
const brand = await first('brands', '&is_active=eq.true');
const page = await first('static_pages', '&is_published=eq.true');

const storefront = ['/', '/shop', product && `/product/${product}`, category && `/category/${category}`, brand && `/brand/${brand}`,
  page && `/page/${page}`, '/cart', '/checkout', '/track-order', '/customer/login', '/about-us', '/contact-us', '/privacy-policy',
  '/return-policy', '/shipping-policy', '/terms-conditions', '/order-success', '/no-such-page'].filter(Boolean);
const admin = ['/admin', '/admin/orders', '/admin/products', '/admin/products/new', '/admin/categories', '/admin/brands', '/admin/customers',
  '/admin/inventory', '/admin/reviews', '/admin/banners', '/admin/content', '/admin/menus', '/admin/pages', '/admin/couriers', '/admin/reports',
  '/admin/accounting', '/admin/expenses', '/admin/income', '/admin/sms-logs', '/admin/webhook-logs', '/admin/activity-log', '/admin/team',
  '/admin/roles', '/admin/settings'];

const browser = await chromium.launch();
const report = [];

async function walk(context, paths, { shots }) {
  const tab = await context.newPage();
  let log;
  tab.on('console', (m) => { if (m.type() === 'error') log.console.push(m.text().slice(0, 300)); });
  tab.on('pageerror', (e) => log.pageErrors.push(String(e.message || e).slice(0, 300)));
  tab.on('response', (r) => {
    const u = new URL(r.url());
    if (u.origin === BASE && /^\/(rest|auth|functions|storage)\/v1\//.test(u.pathname) && r.status() >= 400) {
      log.failed.push(`${r.status()} ${r.request().method()} ${u.pathname}${u.search.slice(0, 120)}`);
    }
  });
  for (const path of paths) {
    log = { path, console: [], pageErrors: [], failed: [], ms: 0, textLength: 0 };
    const t0 = Date.now();
    try {
      await tab.goto(`${BASE}${path}`, { waitUntil: 'networkidle', timeout: 45_000 });
    } catch (e) { log.pageErrors.push(`navigation: ${String(e.message).slice(0, 200)}`); }
    await tab.waitForTimeout(800);
    log.ms = Date.now() - t0;
    log.textLength = (await tab.evaluate(() => document.body?.innerText?.length ?? 0).catch(() => 0));
    log.title = await tab.title().catch(() => '');
    if (shots) {
      const name = path === '/' ? 'home' : path.replace(/[^a-z0-9]+/gi, '_').replace(/^_|_$/g, '');
      await tab.screenshot({ path: `${OUT}/shots/${name}.png`, fullPage: false }).catch(() => {});
    }
    report.push(log);
    console.log(`${log.pageErrors.length || log.failed.length ? 'PROBLEM' : 'ok     '} ${path}  ${log.ms}ms  text=${log.textLength}  errors=${log.pageErrors.length} failed=${log.failed.length} console=${log.console.length}`);
  }
  await tab.close();
}

const isolate = async (ctx) => {
  await ctx.route((url) => new URL(url).origin !== BASE, (route) => route.abort());
  // meta-capi never leaves: answered here so audit visits never reach Meta as real traffic
  await ctx.route((url) => new URL(url).pathname === '/functions/v1/meta-capi', (route) => route.fulfill({ status: 202, contentType: 'application/json', body: '{"success":true,"queued":true}' }));
};

// Storefront: phone-sized screen (most customers) — then the same pages on desktop for a few.
const phone = await browser.newContext({ viewport: { width: 390, height: 844 }, deviceScaleFactor: 2, isMobile: true, hasTouch: true });
await isolate(phone);
await walk(phone, storefront, { shots: true });
const desktop = await browser.newContext({ viewport: { width: 1366, height: 860 } });
await isolate(desktop);
report.push({ path: '--- desktop ---' });
await walk(desktop, storefront.slice(0, 4), { shots: false });
for (const p of storefront.slice(0, 4)) {
  const tab = await desktop.newPage();
  await tab.goto(`${BASE}${p}`, { waitUntil: 'networkidle', timeout: 45_000 }).catch(() => {});
  await tab.screenshot({ path: `${OUT}/shots/desktop_${p === '/' ? 'home' : p.replace(/[^a-z0-9]+/gi, '_').replace(/^_|_$/g, '')}.png` }).catch(() => {});
  await tab.close();
}

// Admin: sign in through the real login form, then every admin page (report only, no screenshots).
// Skipped when no admin account is given (e.g. a walk of a deployed test site).
if (process.env.ADMIN_EMAIL) {
const adminCtx = await browser.newContext({ viewport: { width: 1440, height: 900 } });
await isolate(adminCtx);
const login = await adminCtx.newPage();
await login.goto(`${BASE}/admin/login`, { waitUntil: 'networkidle' });
await login.fill('#email', process.env.ADMIN_EMAIL);
await login.fill('#password', process.env.ADMIN_PASSWORD);
await Promise.all([login.waitForURL((u) => !u.pathname.endsWith('/admin/login'), { timeout: 30_000 }).catch(() => {}), login.click('button[type=submit]')]);
const signedIn = !login.url().endsWith('/admin/login');
console.log(`admin sign-in: ${signedIn ? 'ok' : 'FAILED'} (${login.url()})`);
report.push({ path: '--- admin ---', signedIn });
await login.close();
if (signedIn) await walk(adminCtx, admin, { shots: false });
}

await browser.close();
fs.writeFileSync(`${OUT}/report.json`, JSON.stringify(report, null, 1));
const problems = report.filter((r) => r.pageErrors?.length || r.failed?.length);
console.log(`\n${report.filter((r) => r.ms !== undefined).length} pages, ${problems.length} with errors or failed requests`);
