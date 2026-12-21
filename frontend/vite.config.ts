import { defineConfig } from "vite";
import react from "@vitejs/plugin-react-swc";
import path from "path";
import { componentTagger } from "lovable-tagger";
import { VitePWA } from "vite-plugin-pwa";

// https://vitejs.dev/config/
export default defineConfig(({ mode }) => ({
  server: {
    host: "::",
    port: 8080,
    hmr: {
      overlay: false,
    },
    headers: {
      'Cache-Control': 'no-store',
    },
    // Local development: forward the Supabase-style API paths to Laravel (`php artisan serve`).
    proxy: Object.fromEntries(
      ['/auth/v1', '/rest/v1', '/storage/v1', '/functions/v1', '/favicon.ico', '/favicon.png', '/apple-touch-icon.png', '/pwa-512x512.png', '/icon-192.png'].map((p) => [
        p,
        { target: process.env.BACKEND_DEV_URL || 'http://127.0.0.1:8000', changeOrigin: true },
      ]),
    ),
  },
  plugins: [
    react(),
    mode === "development" && componentTagger(),
    // Strip <link rel="modulepreload"> tags for admin-only and deferred
    // (LazyMount / IdleMount) chunks from the built index.html. Vite emits
    // preload tags for every chunk reachable in the dynamic-import graph,
    // which forces the storefront to fetch 100+ KB gzip of admin/chart JS
    // that never runs before LCP. The chunks are still fetched on demand
    // via React.lazy() when actually needed. Mirrors the strip logic in
    // scripts/prerender.mjs so ANY deployed HTML (Lovable preview, custom
    // origin, prerender output) benefits — not just prerendered routes.
    mode !== "development" && {
      name: "strip-deferred-modulepreloads",
      transformIndexHtml: {
        order: "post" as const,
        handler(html: string) {
          const DEFERRED = [
            /^charts-/, /^forms-/, /^dnd-/, /^date-utils-/, /^sanitize-/,
            /^barcode-/, /^cmdk-vaul-/,
            /^CategoryShowcase-/, /^FeaturedProducts-/, /^NewArrivals-/,
            /^ProductGrid-/, /^useProducts-/, /^useProductRatings-/,
            /^MobileBottomNav-/, /^WhatsAppFloatingButton-/, /^ScrollToTopButton-/,
            /^CheckoutModal-/, /^CheckoutLineItems-/, /^Confetti-/,
            /^star-/, /^package-/, /^package-x-/, /^check-/, /^dialog-/,
          ];
          return html.replace(
            /<link[^>]*rel="modulepreload"[^>]*href="\/assets\/([^"]+?\.js)"[^>]*>\s*/g,
            (match, file) => (DEFERRED.some((rx) => rx.test(file)) ? "" : match),
          );
        },
      },
    },
    VitePWA({
      registerType: "autoUpdate",
      // Load the worker registration with `defer` so it never blocks first paint.
      injectRegister: "script-defer",
      // Icons are served by the backend from the Branding setting; nothing is precached (a
      // cached icon would hide a new favicon).
      includeAssets: [],
      manifest: {
        name: "ChinaStoreBD – Online Shopping",
        short_name: "ChinaStoreBD",
        description: "আপনার পছন্দের পণ্য কিনুন সেরা দামে",
        theme_color: "#7C3AED",
        background_color: "#f8f9fb",
        display: "standalone",
        start_url: "/",
        icons: [
          { src: "/icon-192.png", sizes: "192x192", type: "image/png" },
          { src: "/pwa-512x512.png", sizes: "512x512", type: "image/png", purpose: "any maskable" },
        ],
      },
      workbox: {
        // Never precache HTML or every hashed JS chunk: an old worker can
        // reference removed deploy assets and abort installation with a 404.
        // Navigation stays network-only so admin and checkout use current HTML.
        globPatterns: [],
        navigateFallback: null,
        cleanupOutdatedCaches: true,
        // No runtime caching. Hashed JS/CSS are served with `immutable` (public/_headers),
        // so the browser HTTP cache already returns them instantly. Routing them
        // through the worker (CacheFirst + ExpirationPlugin) cost 0.3–2.7 s per
        // chunk on admin navigations (IndexedDB bookkeeping on a full cache), and
        // cross-origin storage images are opaque, so the worker never cached them
        // anyway — it only serialised ~80 product thumbnails on the admin list.
        // A chunk removed by a newer deploy is recovered by lazyRetry's reload.
        runtimeCaching: [],
      },
    }),
  ].filter(Boolean),
  resolve: {
    alias: {
      "@": path.resolve(__dirname, "./src"),
    },
  },
  build: {
    // .vite/manifest.json: Laravel's product page names the product page's code files from it.
    manifest: true,
    // Target modern browsers for smaller bundles
    target: "esnext",
    // Enable CSS code splitting
    cssCodeSplit: true,
    rollupOptions: {
      output: {
        manualChunks: {
          // Vendor chunks for better caching
          "react-vendor": ["react", "react-dom"],
          // Keep tiny shared utils out of the recharts chunk so storefront
          // pages don't pull 400 KB of chart code just to call cn().
          "ui-utils": ["clsx", "tailwind-merge", "class-variance-authority"],
          "router": ["react-router-dom"],
          "query": ["@tanstack/react-query"],
          "supabase": ["@supabase/supabase-js"],
          // NOTE: Radix primitives are deliberately NOT grouped into a single
          // "ui-vendor" chunk. Grouping forced the storefront entry (which only
          // needs Tooltip + Popover) to download dialog/select/tabs as well —
          // ~31 KB gz eagerly. Letting Rollup place each primitive with its
          // real consumers keeps admin/modal-only primitives off the critical path.
          "carousel": ["embla-carousel-react", "embla-carousel-autoplay"],
          "charts": ["recharts"],
          "forms": ["react-hook-form", "@hookform/resolvers", "zod"],
          "dnd": ["@dnd-kit/core", "@dnd-kit/sortable", "@dnd-kit/modifiers", "@dnd-kit/utilities"],
          "sanitize": ["dompurify"],
          "barcode": ["jsbarcode", "qrcode.react"],
        },
      },
    },
  },
}));
