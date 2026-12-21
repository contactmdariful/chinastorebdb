#!/usr/bin/env node
/**
 * Route discovery for build-time prerendering.
 *
 * Reads active categories, brands, and published static pages from Supabase
 * and writes the full list of routes to prerender into
 * `dist/prerender-routes.json`. Runs before the prerender step.
 *
 * Never prerender: cart, checkout, auth, order/payment success, invoices,
 * admin. See EXCLUDED_PATTERNS.
 *
 * Product detail routes ARE prerendered: measurement showed non-prerendered
 * routes fall back to the homepage snapshot, which breaks hydration and left
 * the buy area as a skeleton for 5-6s on ad traffic.
 */
import { writeFileSync, mkdirSync, existsSync } from "node:fs";
import { resolve, dirname } from "node:path";
import { fileURLToPath } from "node:url";
import { config as loadDotenv } from "dotenv";
import { createClient } from "@supabase/supabase-js";

const __dirname = dirname(fileURLToPath(import.meta.url));
const projectRoot = resolve(__dirname, "..");
loadDotenv({ path: resolve(projectRoot, ".env") });

const SUPABASE_URL = process.env.VITE_SUPABASE_URL;
const SUPABASE_KEY = process.env.VITE_SUPABASE_PUBLISHABLE_KEY;

if (!SUPABASE_URL || !SUPABASE_KEY) {
  console.error("[generate-routes] Missing VITE_SUPABASE_URL or VITE_SUPABASE_PUBLISHABLE_KEY. Aborting.");
  process.exit(1);
}

const STATIC_ROUTES = [
  "/",
  "/shop",
  "/track-order",
  "/page/about-us",
  "/page/contact-us",
  "/page/shipping-policy",
  "/page/return-policy",
  "/page/privacy-policy",
  "/page/terms-conditions",
];

/**
 * Any route matching one of these is NEVER prerendered — either because it
 * requires a session, is transactional, or (in the case of /product/*) is
 * excluded by explicit product-owner instruction.
 */
export const EXCLUDED_PATTERNS = [
  /^\/cart$/,
  /^\/checkout$/,
  /^\/customer\/login$/,
  /^\/my-orders$/,
  /^\/payment-success$/,
  /^\/payment-cancel$/,
  /^\/order-success$/,
  /^\/invoice\//,
  /^\/install$/,
  /^\/admin(\/|$)/,
  /^\/seo-debug/,
];

async function main() {
  const supabase = createClient(SUPABASE_URL, SUPABASE_KEY, {
    auth: { persistSession: false },
    global: { fetch: (input, init) => fetch(input, { ...init, signal: AbortSignal.timeout(12_000) }) },
  });

  const [categoriesRes, brandsRes, staticPagesRes, productsRes] = await Promise.all([
    supabase.from("categories").select("slug").eq("is_active", true),
    supabase.from("brands").select("slug").eq("is_active", true),
    supabase.from("static_pages").select("slug").eq("is_published", true),
    supabase
      .from("products")
      .select("slug")
      .eq("is_active", true)
      .order("created_at", { ascending: false })
      .limit(Number(process.env.PRERENDER_PRODUCT_LIMIT || 40)),
  ]);

  if (categoriesRes.error) throw new Error(`categories: ${categoriesRes.error.message}`);
  if (brandsRes.error) throw new Error(`brands: ${brandsRes.error.message}`);
  if (staticPagesRes.error) throw new Error(`static_pages: ${staticPagesRes.error.message}`);
  if (productsRes.error) throw new Error(`products: ${productsRes.error.message}`);

  const categorySlugs = (categoriesRes.data ?? []).map((r) => r.slug).filter(Boolean);
  const brandSlugs = (brandsRes.data ?? []).map((r) => r.slug).filter(Boolean);
  const pageSlugs = (staticPagesRes.data ?? []).map((r) => r.slug).filter(Boolean);
  const productSlugs = (productsRes.data ?? []).map((r) => r.slug).filter(Boolean);

  const dynamicRoutes = [
    ...categorySlugs.map((s) => `/category/${s}`),
    ...brandSlugs.map((s) => `/brand/${s}`),
    ...pageSlugs.map((s) => `/page/${s}`),
    ...productSlugs.map((s) => `/product/${s}`),
  ];

  const all = Array.from(new Set([...STATIC_ROUTES, ...dynamicRoutes]));
  const routes = all.filter((r) => !EXCLUDED_PATTERNS.some((re) => re.test(r)));

  const outDir = resolve(projectRoot, "dist");
  if (!existsSync(outDir)) mkdirSync(outDir, { recursive: true });
  const outPath = resolve(outDir, "prerender-routes.json");

  writeFileSync(
    outPath,
    JSON.stringify(
      {
        generatedAt: new Date().toISOString(),
        counts: {
          static: STATIC_ROUTES.length,
          categories: categorySlugs.length,
          brands: brandSlugs.length,
          staticPages: pageSlugs.length,
          total: routes.length,
        },
        routes,
      },
      null,
      2,
    ),
  );

  console.log(`[generate-routes] Wrote ${routes.length} routes to dist/prerender-routes.json`);
  console.log(`  static:     ${STATIC_ROUTES.length}`);
  console.log(`  categories: ${categorySlugs.length}`);
  console.log(`  brands:     ${brandSlugs.length}`);
  console.log(`  cms pages:  ${pageSlugs.length}`);
}

main().catch((err) => {
  console.error("[generate-routes] Failed:", err);
  process.exit(1);
});
