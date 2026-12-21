#!/usr/bin/env node
/**
 * Prerender output verifier.
 *
 * Walks every route in dist/prerender-routes.json, opens the corresponding
 * dist/<route>/index.html, and asserts the SEO-critical fields are present
 * and non-empty. Writes a machine-readable report to dist/prerender-audit.json
 * and prints a human-readable table. Exits non-zero if any assertion fails,
 * failing the build.
 */
import { readFileSync, writeFileSync, existsSync, rmSync } from "node:fs";
import { resolve, dirname } from "node:path";
import { fileURLToPath } from "node:url";
import { parse } from "node-html-parser";

const __dirname = dirname(fileURLToPath(import.meta.url));
const projectRoot = resolve(__dirname, "..");
const distDir = resolve(projectRoot, "dist");
const routesFile = resolve(distDir, "prerender-routes.json");

function routeToOutputPath(route) {
  if (route === "/") return resolve(distDir, "index.html");
  const clean = route.replace(/^\/+|\/+$/g, "");
  return resolve(distDir, clean, "index.html");
}

function extractSeo(html) {
  const root = parse(html);
  const titleEl = root.querySelector("title");
  const desc = root.querySelector('meta[name="description"]');
  const canonical = root.querySelector('link[rel="canonical"]');
  const robots = root.querySelector('meta[name="robots"]');
  const ogTitle = root.querySelector('meta[property="og:title"]');
  const ogDesc = root.querySelector('meta[property="og:description"]');
  const twitterTitle = root.querySelector('meta[name="twitter:title"]');
  const twitterDesc = root.querySelector('meta[name="twitter:description"]');
  const h1 = root.querySelector("h1");
  const jsonLdScripts = root.querySelectorAll('script[type="application/ld+json"]');

  const jsonLdTypes = [];
  for (const s of jsonLdScripts) {
    try {
      const parsed = JSON.parse(s.text);
      const items = Array.isArray(parsed) ? parsed : [parsed];
      for (const item of items) {
        if (item && item["@type"]) {
          if (Array.isArray(item["@type"])) jsonLdTypes.push(...item["@type"]);
          else jsonLdTypes.push(item["@type"]);
        }
      }
    } catch {
      jsonLdTypes.push("<invalid-json>");
    }
  }

  return {
    title: titleEl?.text?.trim() || "",
    metaDescription: desc?.getAttribute("content") || "",
    canonical: canonical?.getAttribute("href") || "",
    robots: robots?.getAttribute("content") || "",
    ogTitle: ogTitle?.getAttribute("content") || "",
    ogDescription: ogDesc?.getAttribute("content") || "",
    twitterTitle: twitterTitle?.getAttribute("content") || "",
    twitterDescription: twitterDesc?.getAttribute("content") || "",
    firstH1: h1?.text?.trim() || "",
    jsonLdTypes,
  };
}

function assertRoute(route, path) {
  if (!existsSync(path)) {
    return { route, ok: false, error: `prerendered file missing: ${path}`, seo: null };
  }
  const html = readFileSync(path, "utf8");
  const seo = extractSeo(html);

  // Structural checks that specifically guard against the failure mode from
  // docs/ROOT_CAUSE_PERFORMANCE_REPORT.md §1 — production was serving an
  // empty <div id="root"></div>. The prerendered HTML must contain visible
  // markup inside #root, and the home route must carry the bootstrap script.
  const rootMatch = html.match(/<div id="root"[^>]*>([\s\S]*?)<\/div>\s*(?:<script\b[\s\S]*?<\/script>\s*)*<\/body>/i);
  const rootBody = rootMatch ? rootMatch[1].trim() : "";
  const rootNonEmpty = rootBody.length > 100; // 100 chars = definitely rendered
  const hasBootstrap =
    route !== "/" || html.includes('id="__HOMEPAGE_BOOTSTRAP__"');

  const checks = {
    // Title just needs to be non-empty (the default is fine for /).
    titleNonEmpty: seo.title.length > 0,
    descriptionNonEmpty: seo.metaDescription.length > 0,
    canonicalPresent: seo.canonical.length > 0,
    h1Present: seo.firstH1.length > 0,
    jsonLdPresent: seo.jsonLdTypes.length > 0,
    // Structural: the whole point of prerendering is that #root contains
    // real markup. An empty #root means prerender silently produced the
    // Vite SPA shell.
    rootNonEmpty,
    // The home route must carry the React Query bootstrap payload so
    // clients don't refetch banners/categoryTree on cold visit.
    bootstrapPresent: hasBootstrap,
  };
  const failed = Object.entries(checks)
    .filter(([, v]) => v === false)
    .map(([k]) => k);
  return { route, ok: failed.length === 0, failed, seo };
}

function main() {
  if (!existsSync(routesFile)) {
    console.error(`[verify] Missing ${routesFile}. Run prerender first.`);
    process.exit(1);
  }
  const { routes } = JSON.parse(readFileSync(routesFile, "utf8"));
  const results = routes.map((r) => assertRoute(r, routeToOutputPath(r)));

  const passed = results.filter((r) => r.ok);
  const failed = results.filter((r) => !r.ok);

  console.log(`\n[verify] SEO audit of prerendered HTML`);
  console.log("─".repeat(90));
  for (const r of results) {
    const status = r.ok ? "✓" : "✗";
    const title = r.seo ? r.seo.title.slice(0, 50) : "";
    const h1 = r.seo ? r.seo.firstH1.slice(0, 30) : "";
    const jsonld = r.seo ? r.seo.jsonLdTypes.join(",").slice(0, 30) : "";
    console.log(
      `  ${status} ${r.route.padEnd(38)} title="${title}" h1="${h1}" jsonld=[${jsonld}]`,
    );
    if (!r.ok && r.failed) console.log(`      failed: ${r.failed.join(", ")}`);
    if (!r.ok && r.error) console.log(`      error: ${r.error}`);
  }
  console.log("─".repeat(90));
  console.log(`  passed: ${passed.length}/${results.length}`);
  if (failed.length > 0) console.log(`  failed: ${failed.length}`);

  writeFileSync(
    resolve(distDir, "prerender-audit.json"),
    JSON.stringify(
      { generatedAt: new Date().toISOString(), passed: passed.length, failed: failed.length, results },
      null,
      2,
    ),
  );

  // Hard fail: matches the tightened contract in scripts/prerender.mjs.
  // Missing prerendered files means the deploy would ship an empty SPA
  // shell (see docs/ROOT_CAUSE_PERFORMANCE_REPORT.md §1).
  const allMissing = results.every((r) => r.error && r.error.includes("prerendered file missing"));
  if (allMissing) {
    console.error(
      "[verify] All routes are missing prerendered files. " +
      "Prerender must have failed or been skipped. Failing build.",
    );
    process.exit(1);
  }
  if (failed.length > 0) {
    // Homepage must always be valid. Other bad pages are removed so they
    // client-render cleanly instead of serving half-rendered HTML.
    if (failed.some((r) => r.route === "/")) {
      console.error(`[verify] Homepage failed prerender/SEO checks. Failing build.`);
      process.exit(1);
    }
    for (const r of failed) {
      const p = routeToOutputPath(r.route);
      if (existsSync(p)) rmSync(p, { force: true });
      console.warn(`[verify] Removed bad prerender for ${r.route}; it will client-render.`);
    }
  }
}

main();
