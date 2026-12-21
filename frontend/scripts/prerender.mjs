#!/usr/bin/env node
/**
 * Build-time prerenderer for the SPA.
 *
 * 1. Starts a static file server on 127.0.0.1:<port> serving ./dist.
 * 2. Launches headless Chromium (system binary if available, else puppeteer's).
 * 3. For each route in dist/prerender-routes.json, navigates the browser,
 *    waits for React to render + network idle, extracts the fully-hydrated
 *    <html>, rewrites the <script> tag references to be relative-safe, and
 *    writes it to dist/<route>/index.html (or dist/index.html for "/").
 * 4. If Chromium is not available the script exits with code 0 and a warning
 *    so the deploy still succeeds with the SPA shell (soft-fail).
 */
import { readFileSync, writeFileSync, existsSync, mkdirSync, rmSync } from "node:fs";
import { resolve, dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import { createServer } from "node:http";
import serveHandler from "serve-handler";
import puppeteer from "puppeteer-core";
import { config as loadDotenv } from 'dotenv';
import { createPublicResponseCache } from './public-response-cache.mjs';
import { restoreAsyncStylesheets, hoistImagePreloads, restoreProductVideoPosters, stripAppliedTheme } from './prerender-html.mjs';
import { writeSpaShells } from './spa-shell.mjs';

const __dirname = dirname(fileURLToPath(import.meta.url));
const projectRoot = resolve(__dirname, "..");
loadDotenv({ path: resolve(projectRoot, '.env') });
const distDir = resolve(projectRoot, "dist");
const routesFile = resolve(distDir, "prerender-routes.json");

const PORT = Number(process.env.PRERENDER_PORT || 5199);
const NAV_TIMEOUT_MS = Number(process.env.PRERENDER_NAV_TIMEOUT_MS || 30_000);
const BUILD_BUDGET_MS = Number(process.env.PRERENDER_BUDGET_MS || 180_000);
const PUBLIC_ORIGIN = (process.env.PUBLIC_ORIGIN || "https://chinastorebdb.com").replace(/\/+$/, "");

// The SPA fallback MUST be a pristine copy of the built shell. Previously the
// static server rewrote every unknown path to /index.html — which the "/"
// route had already overwritten with the homepage snapshot. Every later route
// therefore inherited the homepage's <head>: its high-priority hero-banner
// preload, its homepage bootstrap payload, its image prefetches and its
// canonical URL. That mismatch is what forced React to discard the
// prerendered DOM (errors #418/#423) and re-render from scratch.
const SHELL_FILE = "__prerender-shell.html";

function findChromium() {
  if (process.env.PUPPETEER_EXECUTABLE_PATH) return process.env.PUPPETEER_EXECUTABLE_PATH;
  const candidates = [
    "/bin/chromium",
    "/usr/bin/chromium",
    "/usr/bin/chromium-browser",
    "/usr/bin/google-chrome",
    "/usr/bin/google-chrome-stable",
  ];
  for (const p of candidates) {
    try {
      if (existsSync(p)) return p;
    } catch {}
  }
  return null;
}

function routeToOutputPath(route) {
  if (route === "/") return resolve(distDir, "index.html");
  const clean = route.replace(/^\/+|\/+$/g, "");
  return resolve(distDir, clean, "index.html");
}

async function startStaticServer() {
  return new Promise((resolvePromise, rejectPromise) => {
    const server = createServer((req, res) => {
      return serveHandler(req, res, {
        public: distDir,
        rewrites: [{ source: "**", destination: `/${SHELL_FILE}` }],
        cleanUrls: false,
      });
    });
    server.on("error", rejectPromise);
    server.listen(PORT, "127.0.0.1", () => resolvePromise(server));
  });
}

async function prerenderRoute(page, route) {
  const url = `http://127.0.0.1:${PORT}${route}`;
  await page.goto(url, { waitUntil: "domcontentloaded", timeout: NAV_TIMEOUT_MS });
  // Wait for React to mount + SEOHead useEffect to run.
  await page.waitForFunction(
    (r) => {
      const root = document.getElementById("root");
      const qc = window.__QC__;
      if (!root?.childNodes.length || !qc || qc.isFetching() > 0) return false;
      if (r === '/') return !!qc.getQueryData(['banners']) && !!qc.getQueryData(['category-tree']);
      if (r.startsWith('/product/')) return !!qc.getQueryData(['product', r.slice('/product/'.length)]);
      if (r === '/shop' || r.startsWith('/category/') || r.startsWith('/brand/')) {
        return qc.getQueryCache().getAll().some(q => q.queryKey[0] === 'products-paged'
          && q.getObserversCount() > 0 && q.state.status === 'success');
      }
      return !!document.querySelector('h1');
    },
    { timeout: NAV_TIMEOUT_MS },
    route,
  );
  await page.evaluate(() => new Promise(resolve => requestAnimationFrame(() => requestAnimationFrame(resolve))));
  // Never ship the error-boundary recovery screen as a route's SEO snapshot:
  // fail the route so it client-renders cleanly instead.
  if (await page.evaluate(() => !!document.querySelector("[data-app-render-error]"))) {
    throw new Error("page rendered the error boundary");
  }

  // Tag the HTML so main.tsx knows this was prerendered, AND which path the
  // snapshot belongs to. If hosting ever serves this file for a different
  // path, main.tsx does a clean client render instead of a doomed hydration.
  await page.evaluate((r) => {
    document.documentElement.setAttribute("data-prerendered", "true");
    document.documentElement.setAttribute("data-prerender-path", r);
  }, route);

  const bootstrapScripts = [];

  if (route === "/") {
    const payload = await page.evaluate(() => {
      const qc = /** @type {any} */ (window).__QC__;
      if (!qc) return null;
      const banners = qc.getQueryData(["banners"]);
      const categoryTree = qc.getQueryData(["category-tree"]);
      if (!banners && !categoryTree) return null;
      return { banners: banners ?? [], categoryTree: categoryTree ?? [], ts: Date.now() };
    });
    if (payload) {
      bootstrapScripts.push(
        `<script id="__HOMEPAGE_BOOTSTRAP__" type="application/json">${escapeJson(payload)}</script>`,
      );
      console.log(
        `  · embedded homepage bootstrap: ${payload.banners.length} banners, ${payload.categoryTree.length} categories`,
      );
    } else {
      console.warn("  · homepage bootstrap payload unavailable (queryClient empty)");
    }
  }

  // Product routes embed the product itself so name, price, images, variants
  // and stock paint on the first frame with zero network requests.
  const productSlug = route.startsWith("/product/") ? route.slice("/product/".length) : null;
  if (productSlug) {
    const payload = await page.evaluate((slug) => {
      const qc = /** @type {any} */ (window).__QC__;
      if (!qc) return null;
      const product = qc.getQueryData(["product", slug]);
      const variants = qc.getQueryData(["product-variants", product?.id]);
      const colors = qc.getQueryData(["colors", "active"]);
      if (!product) return null;
      return { slug, product, variants: variants ?? null, colors: colors ?? null, ts: Date.now() };
    }, productSlug);
    if (payload) {
      bootstrapScripts.push(
        `<script id="__PRODUCT_BOOTSTRAP__" type="application/json">${escapeJson(payload)}</script>`,
      );
      console.log(`  · embedded product bootstrap: ${payload.product?.name_en ?? productSlug}`);
    } else {
      console.warn(`  · product bootstrap unavailable for ${productSlug}`);
    }
  }

  if (route === '/shop' || route.startsWith('/category/') || route.startsWith('/brand/')) {
    const payload = await page.evaluate((path) => {
      const qc = window.__QC__;
      if (!qc) return null;
      const allowed = ['products-paged', 'products-price-bounds', 'categories-grouped', 'category-tree', 'brands'];
      const queries = qc.getQueryCache().getAll()
        .filter(q => q.state.status === 'success' && q.getObserversCount() > 0 && allowed.includes(String(q.queryKey[0])))
        .map(q => ({ key: q.queryKey, data: q.state.data }));
      return { path, queries, ts: Date.now() };
    }, route);
    if (payload) bootstrapScripts.push(`<script id="__LISTING_BOOTSTRAP__" type="application/json">${escapeJson(payload)}</script>`);
  }

  let html = await page.content();
  html = stripAppliedTheme(hoistImagePreloads(restoreAsyncStylesheets(restoreProductVideoPosters(stripMetaPixel(stripDeferredModulepreloads(html))))));
  html = fixRouteUrls(html, route);
  if (bootstrapScripts.length > 0) {
    // Inject before </head> so it's parsed before the entry <script> runs.
    html = html.replace("</head>", `${bootstrapScripts.join("")}</head>`);
  }
  return `<!doctype html>\n${html}`;
}

function escapeJson(payload) {
  return JSON.stringify(payload)
    .replace(/</g, "\\u003c")
    .replace(/>/g, "\\u003e")
    .replace(/&/g, "\\u0026");
}

/**
 * The prerenderer runs on 127.0.0.1, and SEOHead writes canonical/og:url from
 * the public origin. Force both to the real per-route public URL so every
 * prerendered page carries its own canonical instead of the homepage's.
 */
function fixRouteUrls(html, route) {
  const url = route === "/" ? `${PUBLIC_ORIGIN}/` : `${PUBLIC_ORIGIN}${route}`;
  let out = html.replace(
    /<link\b[^>]*rel="canonical"[^>]*>/gi,
    `<link rel="canonical" href="${url}">`,
  );
  if (!/rel="canonical"/i.test(out)) {
    out = out.replace("</head>", `<link rel="canonical" href="${url}"></head>`);
  }
  out = out.replace(
    /<meta\b[^>]*property="og:url"[^>]*>/gi,
    `<meta property="og:url" content="${url}">`,
  );
  return out;
}

/**
 * If the Meta Pixel loader ever runs inside Puppeteer (e.g. a route that
 * initializes it synchronously before our webdriver guard executes), it
 * would leave a `<script src="https://connect.facebook.net/.../fbevents.js">`
 * tag baked into the prerendered HTML. Every visitor would then fetch and
 * parse ~85 KB of third-party JS before their own first paint.
 *
 * Strip any such tags (and inline fbq bootstrap) as a safety net so the
 * shipped HTML never carries Meta Pixel code. Real users still get the
 * pixel — but only after `load` + idle, injected client-side.
 */
function stripMetaPixel(html) {
  return html
    .replace(
      /<script\b[^>]*\bdata-fb-pixel\b[^>]*>[\s\S]*?<\/script>\s*/gi,
      '',
    )
    // Any script loaded from Meta's CDN: fbevents.js AND the
    // /signals/config/<pixel-id>?...domain=127.0.0.1 config script that
    // fbevents injects at runtime. Baking the config script into the shipped
    // HTML pins a stale pixel build to the prerender host (127.0.0.1), which
    // makes Meta's Pixel Helper / Events Manager report a broken or
    // wrong-domain pixel on the real site.
    .replace(
      /<script\b[^>]*src="https?:\/\/connect\.facebook\.net\/[^"]*"[^>]*>[\s\S]*?<\/script>\s*/gi,
      '',
    )
    .replace(
      /<script\b[^>]*src="https?:\/\/[^"]*facebook\.com\/[^"]*"[^>]*>[\s\S]*?<\/script>\s*/gi,
      '',
    );
}

/**
 * Vite emits <link rel="modulepreload"> for every chunk reachable through
 * the dynamic-import graph, including ones we intentionally defer with
 * LazyMount / IdleMount and vendor chunks that are only used on admin routes
 * (charts/forms/dnd/date-utils/sanitize/barcode/cmdk-vaul). Preloading them
 * on public routes forces the browser to download 100+ KB gzip of JS that
 * never runs before LCP, hurting TBT and mobile Lighthouse.
 *
 * This strips those <link rel="modulepreload"> tags from the prerendered
 * HTML. The chunks are still fetched on demand (React.lazy / dynamic import),
 * just without eager preload competition.
 */
const DEFERRED_CHUNK_PATTERNS = [
  // Admin-only vendor bundles reachable from App.tsx lazy admin routes.
  /^charts-/, /^forms-/, /^dnd-/, /^date-utils-/, /^sanitize-/,
  /^barcode-/, /^cmdk-vaul-/,
  // Below-the-fold homepage sections (LazyMount).
  /^CategoryShowcase-/, /^FeaturedProducts-/, /^NewArrivals-/,
  /^ProductGrid-/, /^useProducts-/, /^useProductRatings-/,
  // Idle-mounted floating widgets and checkout modal.
  /^MobileBottomNav-/, /^WhatsAppFloatingButton-/, /^ScrollToTopButton-/,
  /^CheckoutModal-/, /^CheckoutLineItems-/, /^Confetti-/,
  // Lucide icon chunks pulled in by deferred trees.
  /^star-/, /^package-/, /^package-x-/, /^check-/, /^dialog-/,
];

function stripDeferredModulepreloads(html) {
  return html.replace(
    /<link[^>]*rel="modulepreload"[^>]*href="\/assets\/([^"]+?\.js)"[^>]*>\s*/g,
    (match, file) => {
      // Preloads injected at runtime (idle route prefetch: Shop, ProductDetail,
      // Cart, toasts…) carry as="script". Baking them into the snapshot makes
      // every visitor download ~35 non-critical chunks before LCP.
      if (/\bas="script"/.test(match)) return "";
      const isDeferred = DEFERRED_CHUNK_PATTERNS.some((rx) => rx.test(file));
      return isDeferred ? "" : match;
    },
  );
}

async function main() {
  if (!existsSync(routesFile)) {
    console.error(`[prerender] Missing ${routesFile}. Run generate-routes first.`);
    process.exit(1);
  }
  const { routes } = JSON.parse(readFileSync(routesFile, "utf8"));
  if (!Array.isArray(routes) || routes.length === 0) {
    console.warn("[prerender] No routes to prerender. Skipping.");
    return;
  }

  let chromium = findChromium();
  if (!chromium) {
    // Vercel / serverless build hosts ship no system browser — fall back to
    // the bundled @sparticuz/chromium binary.
    try {
      const mod = await import("@sparticuz/chromium");
      const sparticuz = mod.default ?? mod;
      chromium = await sparticuz.executablePath();
    } catch (e) {
      console.warn("[prerender] @sparticuz/chromium unavailable:", e?.message);
    }
  }
  if (!chromium) {
    // Historically a soft-fail — but the audit
    // (docs/ROOT_CAUSE_PERFORMANCE_REPORT.md §1) showed production had been
    // silently shipping the empty SPA shell for exactly this reason. Fail
    // hard so CI catches missing browsers. To opt out on a build host that
    // truly has no browser, set PRERENDER_ALLOW_SKIP=1.
    const msg =
      "[prerender] No Chromium binary found. " +
      "Install chromium/google-chrome or set PUPPETEER_EXECUTABLE_PATH. " +
      "Skipping would ship an empty SPA shell (no Hero, no bootstrap).";
    if (process.env.PRERENDER_ALLOW_SKIP === "1") {
      console.warn(msg + " (PRERENDER_ALLOW_SKIP=1, continuing anyway)");
      return;
    }
    console.error(msg);
    process.exit(1);
  }
  console.log(`[prerender] Using Chromium at ${chromium}`);

  // Freeze a pristine copy of the built shell BEFORE any route is written, and
  // serve that as the SPA fallback so no route ever inherits another route's
  // snapshot.
  const shellPath = resolve(distDir, SHELL_FILE);
  writeFileSync(shellPath, readFileSync(resolve(distDir, "index.html"), "utf8"), "utf8");
  writeSpaShells(distDir, readFileSync(shellPath, 'utf8'));

  const server = await startStaticServer();
  console.log(`[prerender] Static server listening on http://127.0.0.1:${PORT}`);

  let browser;
  const results = [];
  const cache = createPublicResponseCache({
    origin: new URL(process.env.VITE_SUPABASE_URL).origin,
    anonKey: process.env.VITE_SUPABASE_PUBLISHABLE_KEY,
  });
  const deadline = Date.now() + BUILD_BUDGET_MS;
  try {
    browser = await puppeteer.launch({
      executablePath: chromium,
      headless: true,
      args: [
        "--no-sandbox",
        "--disable-setuid-sandbox",
        "--disable-dev-shm-usage",
        "--disable-gpu",
      ],
    });
    const setupPage = async () => {
      const page = await browser.newPage();
      await page.evaluateOnNewDocument(() => { window.__PRERENDER_CAPTURE__ = true; });
      // The PWA service worker would otherwise install inside the prerenderer and fetch requests itself,
      // outside request interception: images were downloaded (and transformed) instead of blocked and
      // public reads skipped the build cache — thousands of extra Supabase requests per build.
      await page.setBypassServiceWorker(true);
      // Never let Meta's pixel scripts execute inside the prerenderer.
      await page.setRequestInterception(true);
      page.on("request", async (req) => {
        const u = req.url();
        if (u.includes("connect.facebook.net") || u.includes("facebook.com/tr") || u.includes("/functions/v1/meta-capi") || u.includes("/realtime/v1/")) {
          req.abort().catch(() => {});
        } else if (['image', 'media', 'font'].includes(req.resourceType())) {
          req.abort().catch(() => {});
        } else {
          try {
            const preflight = cache.preflight(u, req.method());
            if (preflight) { await req.respond(preflight); return; }
            const response = await cache.respond(u, req.method(), req.headers());
            if (response) await req.respond(response);
            else await req.continue();
          } catch {
            await req.abort().catch(() => {});
          }
        }
      });
      await page.setViewport({ width: 1200, height: 800 });
      page.on("pageerror", (err) => console.warn(`  page error: ${err.message}`));
      return page;
    };

    // Render routes in parallel — sequential rendering of 100+ routes was the
    // main cause of 15–20 minute deploys.
    const CONCURRENCY = Math.max(1, Math.min(6, Number(process.env.PRERENDER_CONCURRENCY || 3)));
    const queue = [...routes];
    const retried = new Set();
    const worker = async () => {
      const page = await setupPage();
      while (queue.length) {
        const route = queue.shift();
        if (Date.now() >= deadline && route !== '/') {
          results.push({ route, ok: false, error: 'Build render budget reached; client-render fallback' });
          continue;
        }
        const started = Date.now();
        try {
          const html = await prerenderRoute(page, route);
          const outPath = routeToOutputPath(route);
          mkdirSync(dirname(outPath), { recursive: true });
          writeFileSync(outPath, html, "utf8");
          const ms = Date.now() - started;
          console.log(`  ✓ ${route.padEnd(40)} (${ms}ms)`);
          results.push({ route, ok: true, ms });
        } catch (err) {
          if (!retried.has(route) && Date.now() + NAV_TIMEOUT_MS < deadline) {
            retried.add(route);
            console.warn(`  ↻ ${route}: ${err.message} — retrying later`);
            queue.push(route);
            continue;
          }
          console.error(`  ✗ ${route}: ${err.message}`);
          results.push({ route, ok: false, error: err.message });
        }
      }
      await page.close().catch(() => {});
    };
    await Promise.all(Array.from({ length: Math.min(CONCURRENCY, routes.length) }, worker));
  } finally {
    if (browser) await browser.close();
    server.close();
    try {
      rmSync(shellPath, { force: true });
    } catch {}
  }

  writeFileSync(
    join(distDir, "prerender-report.json"),
    JSON.stringify({ generatedAt: new Date().toISOString(), results }, null, 2),
  );
  const failed = results.filter((r) => !r.ok);
  console.log('[prerender] Shared public request cache:', cache.stats());
  console.log(
    `[prerender] Done. ${results.length - failed.length}/${results.length} succeeded.`,
  );
  if (failed.length > 0) {
    console.warn(`[prerender] ${failed.length} route(s) failed. See dist/prerender-report.json.`);
    // A failed route simply client-renders (main.tsx path check), so drop it
    // from the verify list instead of failing the whole publish. Abort only
    // if the core pages are missing.
    const failedSet = new Set(failed.map((r) => r.route));
    if (failedSet.has("/")) {
      console.error("[prerender] Homepage failed. Aborting.");
      process.exit(1);
    }
    const data = JSON.parse(readFileSync(routesFile, "utf8"));
    data.routes = data.routes.filter((r) => !failedSet.has(r));
    data.skipped = [...failedSet];
    writeFileSync(routesFile, JSON.stringify(data, null, 2));
  }
}

main().catch((err) => {
  console.error("[prerender] Fatal:", err);
  process.exit(1);
});
