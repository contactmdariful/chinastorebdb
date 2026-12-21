/**
 * First-screen snapshots of product pages, so a phone sees the page before the app's code has loaded.
 *
 * For every active product: open the built site in headless Chrome (phone size, reduced motion so the
 * gallery stays on photo 1), let the page render with the live data, then keep #root's HTML. Laravel's
 * /product/{slug} puts it inside the page, but only while the product and site settings still equal the
 * ones the snapshot was made with ("basis" below); otherwise the page loads without it, as before.
 * React replaces the snapshot on its first frame (src/lib/snapshotHandoff.ts), so nothing here runs.
 *
 * Reads only: GET requests and the read RPCs below go to the live API; every other request is refused
 * (no Meta events, no orders, no sign-ins).
 *
 *   SITE_ORIGIN=https://chinastorebdb.com node scripts/snapshot-products.mjs   (after `vite build`)
 * Output: dist/__snapshots/product/<slug>.json  { html, basis, made_at }
 */
import { createServer } from 'node:http';
import { mkdirSync, readFileSync, writeFileSync, existsSync, statSync } from 'node:fs';
import { join, extname, resolve } from 'node:path';

const ORIGIN = (process.env.SITE_ORIGIN || 'https://chinastorebdb.com').replace(/\/+$/, '');
const DIST = resolve(process.env.DIST || 'dist');
const OUT = join(DIST, '__snapshots', 'product');
const CHROME = process.env.CHROME_PATH || '/usr/bin/google-chrome';
const READ_RPCS = new Set(['storefront_bootstrap', 'public_order_number']);
const TYPES = { '.html': 'text/html; charset=utf-8', '.js': 'text/javascript', '.css': 'text/css', '.svg': 'image/svg+xml',
  '.png': 'image/png', '.webp': 'image/webp', '.ico': 'image/x-icon', '.json': 'application/json', '.woff2': 'font/woff2', '.webmanifest': 'application/manifest+json' };

/** Must match ProductPageController::SELECT (a frontend test keeps the app's select and PHP's equal). */
const php = readFileSync(resolve(DIST, '../../backend/app/Http/Controllers/ProductPageController.php'), 'utf8');
const SELECT = /public const SELECT = '([^']+)';/.exec(php)[1].replace(/\s+/g, ' ');

/** What the snapshot shows; Laravel compares the same fields (ProductPageController::basis). */
export function basisOf(row, settings) {
  const images = [...(row.product_images || [])].sort((a, b) => (a.sort_order ?? 0) - (b.sort_order ?? 0)).map((i) => i.image_url);
  const variants = (row.product_variants || []).map((v) => ({ id: v.id, in_stock: Number(v.stock) > 0, color: v.color?.name ?? null, size: v.size?.name ?? null }));
  const { product_variants: _v, product_images: _i, updated_at: _u, ...rest } = row;
  return { product: { ...rest, images, variants }, settings };
}

/** The home snapshot shows the header and hero; Laravel compares the same data (HomePageController::basis). */
const php2 = readFileSync(resolve(DIST, '../../backend/app/Http/Controllers/HomePageController.php'), 'utf8');
const BANNER_SELECT = /public const BANNER_SELECT = '([^']+)';/.exec(php2)[1];
export function basisOfHome(banners, settings, menus) {
  return { banners, settings, menus };
}

async function api(path, init) {
  const res = await fetch(ORIGIN + path, { ...init, headers: { apikey: 'public', ...(init?.headers || {}) } });
  if (!res.ok) throw new Error(`${path} → ${res.status}`);
  return res.json();
}

function serve() {
  return new Promise((done) => {
    const server = createServer(async (req, res) => {
      const url = new URL(req.url, 'http://x');
      if (/^\/(rest|functions|storage|auth)\/v1\//.test(url.pathname)) {
        const rpc = url.pathname.match(/^\/rest\/v1\/rpc\/([a-z_]+)$/)?.[1];
        const ok = req.method === 'GET' || req.method === 'HEAD' || (req.method === 'POST' && rpc && READ_RPCS.has(rpc));
        if (!ok || url.pathname.startsWith('/auth/') || url.pathname.startsWith('/functions/')) {
          res.writeHead(403, { 'content-type': 'application/json' }); res.end('{"message":"snapshot: read-only"}'); return;
        }
        const body = req.method === 'POST' ? await new Promise((r) => { let b = ''; req.on('data', (c) => { b += c; }); req.on('end', () => r(b)); }) : undefined;
        const headers = { apikey: 'public', accept: req.headers.accept || 'application/json', 'content-type': req.headers['content-type'] || 'application/json' };
        for (const h of ['prefer', 'range', 'accept-profile', 'content-profile']) if (req.headers[h]) headers[h] = req.headers[h];
        try {
          const up = await fetch(ORIGIN + url.pathname + url.search, { method: req.method, headers, body });
          const buf = Buffer.from(await up.arrayBuffer());
          res.writeHead(up.status, { 'content-type': up.headers.get('content-type') || 'application/json', ...(up.headers.get('content-range') ? { 'content-range': up.headers.get('content-range') } : {}) });
          res.end(buf);
        } catch (e) { res.writeHead(502); res.end(String(e)); }
        return;
      }
      let file = join(DIST, decodeURIComponent(url.pathname));
      if (!file.startsWith(DIST) || !existsSync(file) || statSync(file).isDirectory()) file = join(DIST, 'index.html');
      res.writeHead(200, { 'content-type': TYPES[extname(file)] || 'application/octet-stream' });
      res.end(readFileSync(file));
    });
    server.listen(0, '127.0.0.1', () => done(server));
  });
}

async function main() {
  const { chromium } = await import('playwright-core');
  // SNAPSHOT_ONLY=slug1,slug2: just these products (the snapshots workflow); SNAPSHOT_HOME=0 skips the home page.
  const only = (process.env.SNAPSHOT_ONLY || '').split(',').map((x) => x.trim()).filter(Boolean);
  const withHome = process.env.SNAPSHOT_HOME !== '0';
  const products = (await api(`/rest/v1/products?select=slug&is_active=eq.true&order=created_at.desc&limit=200`))
    .filter((p) => only.length === 0 || only.includes(p.slug));
  const settings = await api('/rest/v1/site_settings?select=key,value&order=key.asc');
  // FROM_LIVE: open the live site itself (right after a deploy, so the snapshot is exactly what is live).
  const fromLive = process.env.SNAPSHOT_FROM_LIVE === '1';
  const server = fromLive ? null : await serve();
  const base = fromLive ? ORIGIN : `http://127.0.0.1:${server.address().port}`;
  const browser = await chromium.launch({ executablePath: CHROME, args: ['--no-sandbox'] });
  const ctx = await browser.newContext({ viewport: { width: 390, height: 844 }, deviceScaleFactor: 2, isMobile: true, hasTouch: true, reducedMotion: 'reduce',
    userAgent: 'Mozilla/5.0 (Linux; Android 13) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/120.0 Mobile Safari/537.36 ZabelySnapshot' });
  // Images and fonts come from the live site (absolute URLs); nothing else leaves the runner.
  await ctx.route((u) => { const x = new URL(u); return x.origin !== base && x.origin !== ORIGIN && x.hostname !== '127.0.0.1' && !x.hostname.includes('fonts.g'); }, (r) => r.abort());
  // Reads only: no Meta/Clarity, no orders, no carts, no sign-ins (and so no events from this bot).
  await ctx.route((u) => new URL(u).origin === ORIGIN, (r) => {
    const req = r.request(); const path = new URL(req.url()).pathname;
    if (path.startsWith('/functions/') || path.startsWith('/auth/')) return r.abort();
    const rpc = path.match(/^\/rest\/v1\/rpc\/([a-z_]+)$/)?.[1];
    if (req.method() !== 'GET' && req.method() !== 'HEAD' && !(rpc && READ_RPCS.has(rpc))) return r.abort();
    return r.continue();
  });
  mkdirSync(OUT, { recursive: true });

  // Home page first screen (header + hero) — the page most visitors open first. A busy server can drop a
  // request, so a failed page is tried again (up to 3 times, a few seconds apart).
  const home = async () => {
    const banners = await api(`/rest/v1/banners?select=${BANNER_SELECT}&is_active=eq.true&order=sort_order.asc`);
    const menus = await api('/rest/v1/menu_items?select=id,menu_id,title_en,url,parent_id,sort_order,is_active&is_active=eq.true&order=sort_order.asc,id.asc');
    const page = await ctx.newPage();
    await page.goto(`${base}/`, { waitUntil: 'domcontentloaded', timeout: 30_000 });
    await page.waitForSelector('#root [data-hero] img, #root [data-hero] .bg-muted', { state: 'attached', timeout: 15_000 });
    await page.evaluate(async () => {
      const img = document.querySelector('#root [data-hero] img');
      if (img && !img.complete) await new Promise((r) => { img.onload = img.onerror = r; setTimeout(r, 5000); });
      window.scrollTo(0, 0);
    });
    await page.waitForTimeout(300);
    const html = await page.evaluate(() => {
      const root = document.getElementById('root').cloneNode(true);
      root.querySelectorAll('script, noscript, [data-radix-popper-content-wrapper], footer').forEach((n) => n.remove());
      const main = root.querySelector('main');
      if (!main) return '';
      // Keep only the hero inside <main>; the sections below come with the app.
      [...main.children].forEach((c) => { if (!(c.matches('[data-hero]') || c.querySelector('[data-hero]'))) c.remove(); });
      // Only the first banner photo loads before the app runs.
      root.querySelectorAll('[data-hero] img').forEach((img, i) => { if (i > 0) { img.setAttribute('loading', 'lazy'); img.removeAttribute('fetchpriority'); } else img.setAttribute('fetchpriority', 'high'); });
      root.querySelectorAll('img:not([fetchpriority="high"])').forEach((img) => { img.setAttribute('loading', 'lazy'); img.setAttribute('decoding', 'async'); });
      return root.innerHTML;
    });
    await page.close();
    if (!html.includes('data-hero') || html.length < 1000) throw new Error('home did not render');
    writeFileSync(join(DIST, '__snapshots', 'home.json'), JSON.stringify({ html, basis: basisOfHome(banners, settings, menus), made_at: new Date().toISOString() }));
    console.log(`snapshot home: ${Math.round(html.length / 1024)} KB`);
  };
  for (let attempt = 1; withHome && attempt <= 3; attempt++) {
    try { await home(); break; } catch (e) {
      console.log(`snapshot home: ${attempt < 3 ? 'retrying' : 'skipped'} (${String(e.message).split('\n')[0].slice(0, 160)})`);
      await ctx.pages().reduce((p, pg) => p.then(() => pg.close().catch(() => {})), Promise.resolve());
      if (attempt < 3) await new Promise((r) => setTimeout(r, 4000 * attempt));
    }
  }
  // Time-boxed: the deploy never waits long for this. Ad landing pages first.
  const first = (process.env.SNAPSHOT_FIRST || 'zabely-luxesteel-shoe-organizer-rack').split(',');
  const queue = [...products].sort((a, b) => (first.includes(b.slug) ? 1 : 0) - (first.includes(a.slug) ? 1 : 0));
  const deadline = Date.now() + Number(process.env.SNAPSHOT_BUDGET_MS || 6 * 60_000);
  let made = 0;
  const attempts = new Map();
  const one = async ({ slug }) => {
    const page = await ctx.newPage();
    const notes = [];
    page.on('console', (m) => { if (m.type() === 'error' || m.type() === 'warning') notes.push(`console ${m.type()}: ${m.text().slice(0, 160)}`); });
    page.on('pageerror', (e) => notes.push(`pageerror: ${String(e.message).slice(0, 160)}`));
    page.on('requestfailed', (r) => notes.push(`failed ${r.method()} ${r.url().slice(0, 120)} ${r.failure()?.errorText}`));
    page.on('response', (r) => { if (r.status() >= 400) notes.push(`${r.status()} ${r.request().method()} ${r.url().slice(0, 120)}`); });
    try {
      const [row] = await api(`/rest/v1/products?select=${encodeURIComponent(SELECT)}&slug=eq.${encodeURIComponent(slug)}&is_active=eq.true`);
      if (!row) return;
      await page.goto(`${base}/product/${encodeURIComponent(slug)}`, { waitUntil: 'domcontentloaded', timeout: 30_000 });
      await page.waitForSelector('#root [data-order-source="inline"]', { state: 'attached', timeout: 15_000 });
      await page.evaluate(async () => {
        const img = document.querySelector('#root img[fetchpriority="high"]');
        if (img && !img.complete) await new Promise((r) => { img.onload = img.onerror = r; setTimeout(r, 5000); });
        window.scrollTo(0, 0);
      });
      await page.waitForTimeout(300);
      const html = await page.evaluate(() => {
        const root = document.getElementById('root').cloneNode(true);
        root.querySelectorAll('script, noscript, [data-radix-popper-content-wrapper]').forEach((n) => n.remove());
        // Only the first photo downloads before the app runs: the gallery's other photos become the
        // empty slots the app itself starts with, and every other image waits until it is near the screen.
        root.querySelectorAll('[data-gallery-track] > img:not([fetchpriority="high"])').forEach((img) => {
          const slot = document.createElement('div'); slot.className = 'h-full w-full flex-none'; slot.setAttribute('aria-hidden', 'true'); img.replaceWith(slot);
        });
        root.querySelectorAll('img:not([fetchpriority="high"])').forEach((img) => { img.setAttribute('loading', 'lazy'); img.setAttribute('decoding', 'async'); });
        return root.innerHTML;
      });
      if (!html.includes('data-order-source') || html.length < 2000) throw new Error('page did not render');
      writeFileSync(join(OUT, `${encodeURIComponent(slug)}.json`), JSON.stringify({ html, basis: basisOf(row, settings), made_at: new Date().toISOString() }));
      made++;
      console.log(`snapshot ${slug}: ${Math.round(html.length / 1024)} KB`);
    } catch (e) {
      const tries = (attempts.get(slug) || 0) + 1;
      attempts.set(slug, tries);
      if (tries < 3) {
        console.log(`snapshot ${slug}: retrying (${String(e.message).split('\n')[0].slice(0, 120)})`);
        await new Promise((r) => setTimeout(r, 3000 * tries));
        queue.push({ slug }); // tried again at the end of the queue
        return;
      }
      console.log(`snapshot ${slug}: skipped (${String(e.message).split('\n')[0].slice(0, 160)})`);
      if (made === 0) for (const n of notes.slice(0, 12)) console.log('   ', n);
    } finally {
      await page.close().catch(() => {});
    }
  };
  const worker = async () => { while (queue.length && Date.now() < deadline) await one(queue.shift()); };
  await Promise.all(Array.from({ length: 4 }, worker));
  if (queue.length) console.log(`snapshots: time budget used, ${queue.length} products left without one`);
  await browser.close();
  server?.close();
  console.log(`snapshots: ${made} of ${products.length} products`);
}

if (import.meta.url === `file://${process.argv[1]}`) {
  main().catch((e) => { console.log('snapshots skipped:', e.message); process.exit(0); });
}
