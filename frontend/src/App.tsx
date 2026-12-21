import { lazy, Suspense, useEffect } from "react";
import { useQueryClient } from "@tanstack/react-query";
import { prefetchPopularStorefrontData } from "@/lib/prefetch";
import IdleMount from "@/components/common/IdleMount";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { BrowserRouter, Routes, Route, Navigate, useLocation } from "react-router-dom";
import { LanguageProvider } from "@/contexts/LanguageContext";
import { CartProvider } from "@/contexts/CartContext";
import { AuthProvider } from "@/contexts/AuthContext";
import { ThemeProvider } from "@/contexts/ThemeContext";
import DynamicFavicon from "@/components/common/DynamicFavicon";
import ScrollToTop from "@/components/common/ScrollToTop";
import AppErrorBoundary from "@/components/common/AppErrorBoundary";
import { useMetaTracking } from "@/hooks/useMetaTracking";
import { syncClarity } from "@/lib/clarity";
import { useClarityConfig } from "@/lib/storeSettings";
import { useAuth } from "@/contexts/AuthContext";
import { markStaffDevice } from "@/lib/clarity";
const MetaTrackingRoot = () => { useMetaTracking(); return null; };
const ClarityRoot = () => {
  const { pathname } = useLocation();
  const { data: clarity } = useClarityConfig();
  const { isAdmin, isStaff, isSuperAdmin } = useAuth();
  const staff = isAdmin || isStaff || isSuperAdmin;
  const id = clarity?.enabled ? clarity.project_id : '';
  useEffect(() => { if (staff) markStaffDevice(); }, [staff]);
  useEffect(() => { void syncClarity(pathname, id); }, [pathname, id, staff]);
  return null;
};

// Index is eager-imported for the most common landing route. Browser-captured
// SEO snapshots are replaced on the first React commit, never hydrated.
// Other pages stay lazy so admin chunks do not delay the storefront.
import Index from "./pages/Index";
import { lazyRoute } from "@/lib/lazyRoute";

// Toast surfaces are never visible on first paint. Keeping them out of the
// entry chunk removes sonner + @radix-ui/react-toast + next-themes (~63 KB
// raw) from the critical path; they mount once the browser is idle, well
// before any user action can trigger a toast.
// Helper: retry dynamic import on failure (handles Vite HMR / stale chunks).
// After a failed retry, reload the page once so a new deploy's chunks load.
const RELOAD_KEY = "chunk-reload-at";
const lazyRetry = (fn: () => Promise<any>) =>
  lazy(() => fn().catch(() =>
    new Promise<any>((resolve, reject) => {
      setTimeout(() => {
        fn().then(resolve).catch((err) => {
          const last = Number(sessionStorage.getItem(RELOAD_KEY) || 0);
          if (Date.now() - last > 30000) {
            sessionStorage.setItem(RELOAD_KEY, String(Date.now()));
            window.location.reload();
            return;
          }
          reject(err);
        });
      }, 1500);
    })
  ));

/**
 * Warm the lazy chunk of the public route about to boot, so the first client
 * commit replaces the prerender snapshot with the page itself, not the empty
 * route fallback (src/lib/snapshotHandoff.ts).
 */
export function preloadRouteForPath(path: string): Promise<unknown> | undefined {
  if (path.startsWith("/product/")) return ProductDetail.preload();
  if (path === "/shop" || path.startsWith("/category/") || path.startsWith("/brand/")) return Shop.preload();
  if (path.startsWith("/page/")) return Page.preload();
  if (path === "/cart") return Cart.preload();
  if (path === "/track-order") return TrackOrder.preload();
  if (path === "/privacy/advertising") return AdvertisingPrivacy.preload();
  return undefined;
}

const Toaster = lazyRetry(() => import("@/components/ui/toaster").then(m => ({ default: m.Toaster })));
const Sonner = lazyRetry(() => import("@/components/ui/sonner").then(m => ({ default: m.Toaster })));

// Lazy load remaining prerendered public routes + all non-prerendered pages.
const AdvertisingPrivacy = lazyRoute(() => import("./pages/AdvertisingPrivacy"));
const Shop = lazyRoute(() => import("./pages/Shop"));
const Page = lazyRoute(() => import("./pages/Page"));
const TrackOrder = lazyRoute(() => import("./pages/TrackOrder"));

const ProductDetail = lazyRoute(() => import("./pages/ProductDetail"));
const Cart = lazyRoute(() => import("./pages/Cart"));
const Checkout = lazyRetry(() => import("./pages/Checkout"));
const CustomerDashboard = lazyRetry(() => import("./pages/CustomerDashboard"));
const AccountLayout = lazyRetry(() => import("./pages/account/AccountLayout"));
const AccountOverview = lazyRetry(() => import("./pages/account/Overview"));
const AccountOrders = lazyRetry(() => import("./pages/account/Orders"));
const AccountOrderDetail = lazyRetry(() => import("./pages/account/OrderDetail"));
const AccountTrack = lazyRetry(() => import("./pages/account/Track"));
const AccountWishlist = lazyRetry(() => import("./pages/account/Wishlist"));
const AccountAddresses = lazyRetry(() => import("./pages/account/Addresses"));
const AccountPayments = lazyRetry(() => import("./pages/account/Payments"));
const AccountReturns = lazyRetry(() => import("./pages/account/Returns"));
const AccountReviews = lazyRetry(() => import("./pages/account/Reviews"));
const AccountProfile = lazyRetry(() => import("./pages/account/Profile"));
const AccountSupport = lazyRetry(() => import("./pages/account/Support"));
const CustomerLogin = lazyRetry(() => import("./pages/CustomerLogin"));
const PaymentSuccess = lazyRetry(() => import("./pages/PaymentSuccess"));
const PaymentCancel = lazyRetry(() => import("./pages/PaymentCancel"));
const OrderSuccess = lazyRetry(() => import("./pages/OrderSuccess"));
const PublicInvoice = lazyRetry(() => import("./pages/PublicInvoice"));
const NotFound = lazyRetry(() => import("./pages/NotFound"));
const Install = lazyRetry(() => import("./pages/Install"));

// Lazy load all admin pages
const AdminLogin = lazyRetry(() => import("./pages/admin/Login"));
const AdminResetPassword = lazyRetry(() => import("./pages/admin/ResetPassword"));
const AdminDashboard = lazyRetry(() => import("./pages/admin/Dashboard"));
const AdminProducts = lazyRetry(() => import("./pages/admin/Products"));
const AdminProductEditor = lazyRetry(() => import("./pages/admin/ProductEditor"));
const AdminOrders = lazyRetry(() => import("./pages/admin/Orders"));
const AdminOrderDetail = lazyRetry(() => import("./pages/admin/OrderDetailPage"));
const AdminCustomers = lazyRetry(() => import("./pages/admin/Customers"));
const AdminBanners = lazyRetry(() => import("./pages/admin/Banners"));
const AdminCategories = lazyRetry(() => import("./pages/admin/Categories"));
const AdminBrands = lazyRetry(() => import("./pages/admin/Brands"));
const AdminSettings = lazyRetry(() => import("./pages/admin/Settings"));
const AdminInventory = lazyRetry(() => import("./pages/admin/Inventory"));
const AdminMenus = lazyRetry(() => import("./pages/admin/Menus"));
const AdminReviews = lazyRetry(() => import("./pages/admin/Reviews"));
const AdminCoupons = lazyRetry(() => import("./pages/admin/Coupons"));
const AdminLandingPages = lazyRetry(() => import("./pages/admin/LandingPages"));
const AdminLandingTemplates = lazyRetry(() => import("./pages/admin/LandingTemplates"));
const AdminLandingPerformance = lazyRetry(() => import("./pages/admin/LandingPerformance"));
const AdminLandingSettings = lazyRetry(() => import("./pages/admin/LandingSettings"));
const AdminLandingEditor = lazyRetry(() => import("./pages/admin/LandingPageEditor"));
const LandingPage = lazyRetry(() => import("./pages/LandingPage"));
const AdminMetaEvents = lazyRetry(() => import("./pages/admin/MetaEvents"));
const AdminContentManager = lazyRetry(() => import("./pages/admin/ContentManager"));
const AdminStaticPages = lazyRetry(() => import("./pages/admin/StaticPages"));
const AdminAccounting = lazyRetry(() => import("./pages/admin/Accounting"));
const AdminIncome = lazyRetry(() => import("./pages/admin/Income"));
const AdminExpenses = lazyRetry(() => import("./pages/admin/Expenses"));
const AdminReports = lazyRetry(() => import("./pages/admin/Reports"));
const AdminTeamManagement = lazyRetry(() => import("./pages/admin/TeamManagement"));
const AdminRolesPermissions = lazyRetry(() => import("./pages/admin/RolesPermissions"));
const AdminActivityLog = lazyRetry(() => import("./pages/admin/ActivityLog"));
const AdminMyProfile = lazyRetry(() => import("./pages/admin/MyProfile"));
const ProtectedRoute = lazyRetry(() => import("./components/admin/ProtectedRoute"));

// React Query defaults tuned for a "second visit feels instant" experience:
// - Long staleTime: cached data is served immediately on remount / back-nav,
//   with a background revalidation only after 5 min.
// - Long gcTime: keep data around across route changes so back/forward feels
//   truly instant — no re-fetch just because a component unmounted.
// - refetchOnMount=false: components that remount with fresh-enough data do
//   NOT flash a loading state. Data still refreshes on manual invalidation
//   (mutations) or when the staleTime elapses.
// - refetchOnWindowFocus=false: tab-switch does not trigger a background
//   fetch storm — the perceived latency win outweighs the small freshness
//   loss for a storefront.
import { freshQueryDefaults, setupAdminFreshness } from "@/lib/adminFreshness";
const queryClient = new QueryClient({
  defaultOptions: {
    queries: {
      // Storefront: 5 min, no refetch on mount/focus. Admin: 15 s, re-check on open and tab return.
      ...freshQueryDefaults,
      gcTime: 30 * 60 * 1000,
      refetchOnReconnect: 'always',
      retry: 1,
    },
  },
});

// Seed banners + category tree from the prerendered HTML BEFORE any query
// component mounts. This is what makes the Hero and Categories paint
// synchronously on first hydration inside Facebook / Messenger / Instagram
// in-app browsers — no waiting for the first Supabase roundtrip.
import { seedHomepageQueries, seedProductQueries } from "@/lib/homepageBootstrap";
import { setupQueryPersistence } from "@/lib/queryPersist";
import { setupAdminChangeBroadcast, setupStorefrontRevision } from "@/lib/storefrontRevision";

import { startStorefrontBoot } from "@/lib/storefrontBoot";
// One combined request for first-paint public data, started before any component mounts.
startStorefrontBoot();
seedHomepageQueries(queryClient);
seedProductQueries(queryClient);
setupQueryPersistence(queryClient);
setupStorefrontRevision(queryClient);
setupAdminChangeBroadcast(queryClient);
setupAdminFreshness(queryClient);

// Expose the client for the prerender script to snapshot (harmless in prod;
// used only when Puppeteer captures the hydrated homepage cache).
if (typeof window !== "undefined") {
  (window as unknown as { __QC__?: unknown }).__QC__ = queryClient;
}

/**
 * Suspense fallback for lazy route chunks. Rendering `null` avoids the
 * old full-screen spinner flash. Chunks are ~5-10 KB gz and load in
 * <100 ms on 4G, so a brief blank frame is less jarring than a spinner
 * that appears and disappears. Each page renders its own layout+skeleton
 * as soon as it mounts, so the perceived white gap is minimal.
 */
const RouteFallback = () => null;

// Prefetch chunks for likely next routes once the app is idle. This makes
// header-nav clicks feel instant on the first hop.
const IdlePrefetch = () => {
  const queryClient = useQueryClient();
  useEffect(() => {
    if (typeof window === "undefined") return;
    const path = window.location.pathname;
    // Admin, search and collections already own their query budgets. Never
    // warm unused public grids while staff are working or visitors filtering.
    if (path !== '/' && !path.startsWith('/product/') && path !== '/cart') return;
    // Conversion-critical pages own their network budget. Measured on the live
    // product page: this speculative work (featured products + categories +
    // brands + three route chunks) queued ahead of the product's own request,
    // which only started at ~3.9s. On product and cart pages we prefetch
    // nothing until the page has fully loaded, and never the featured grid.
    const isConversionPage = path.startsWith("/product/") || path === "/cart";

    const run = () => {
      if (cancelled) return;
      import("./pages/Cart");
      if (isConversionPage) return;
      import("./pages/Shop");
      import("./pages/ProductDetail");
      // Predictive data prefetch: featured products, categories, brands.
      prefetchPopularStorefrontData(queryClient);
    };

    let cancelled = false;
    const schedule = () => {
      if (cancelled) return;
      const w = window as any;
      if (typeof w.requestIdleCallback === "function") {
        w.requestIdleCallback(run, { timeout: 2000 });
      } else {
        window.setTimeout(run, 1500);
      }
    };

    if (document.readyState !== "complete") {
      window.addEventListener("load", schedule, { once: true });
      return () => {
        cancelled = true;
        window.removeEventListener("load", schedule);
      };
    }
    schedule();
    return () => {
      cancelled = true;
    };
  }, [queryClient]);
  return null;
};


const App = () => (
  <QueryClientProvider client={queryClient}>
    <AuthProvider>
      <LanguageProvider>
        <CartProvider>
          <ThemeProvider>
              <DynamicFavicon />
              <IdleMount>
                <Suspense fallback={null}>
                  <Toaster />
                  <Sonner />
                </Suspense>
              </IdleMount>
              <BrowserRouter>
                <ScrollToTop />
                <MetaTrackingRoot />
                <ClarityRoot />
                <IdlePrefetch />
                <AppErrorBoundary>
                <Suspense fallback={<RouteFallback />}>
                  <Routes>
                    {/* Storefront Routes */}
                    <Route path="/privacy/advertising" element={<AdvertisingPrivacy />} />
                    <Route path="/" element={<Index />} />
                   <Route path="/shop" element={<Shop />} />
                   <Route path="/category/:slug" element={<Shop />} />
                   <Route path="/brand/:slug" element={<Shop />} />
                   <Route path="/product/:slug" element={<ProductDetail />} />
                   <Route path="/lp/:slug" element={<LandingPage />} />
                    <Route path="/cart" element={<Cart />} />
                    <Route path="/checkout" element={<Navigate to="/cart" replace />} />
                    <Route path="/track-order" element={<TrackOrder />} />
                    <Route path="/my-orders" element={<CustomerDashboard />} />
                    <Route path="/account" element={<AccountLayout />}>
                      <Route index element={<AccountOverview />} />
                      <Route path="orders" element={<AccountOrders />} />
                      <Route path="orders/:id" element={<AccountOrderDetail />} />
                      <Route path="track" element={<AccountTrack />} />
                      <Route path="wishlist" element={<AccountWishlist />} />
                      <Route path="addresses" element={<AccountAddresses />} />
                      <Route path="payments" element={<AccountPayments />} />
                      <Route path="returns" element={<AccountReturns />} />
                      <Route path="reviews" element={<AccountReviews />} />
                      <Route path="profile" element={<AccountProfile />} />
                      <Route path="support" element={<AccountSupport />} />
                    </Route>
                    <Route path="/customer/login" element={<CustomerLogin />} />
                    <Route path="/payment-success" element={<PaymentSuccess />} />
                    <Route path="/payment-cancel" element={<PaymentCancel />} />
                    <Route path="/order-success" element={<OrderSuccess />} />
                    <Route path="/invoice/:orderNumber" element={<PublicInvoice />} />
                    <Route path="/page/:slug" element={<Page />} />
                    <Route path="/privacy-policy" element={<Navigate to="/page/privacy-policy" replace />} />
                    <Route path="/return-policy" element={<Navigate to="/page/return-policy" replace />} />
                    <Route path="/shipping-policy" element={<Navigate to="/page/shipping-policy" replace />} />
                    <Route path="/terms-conditions" element={<Navigate to="/page/terms-conditions" replace />} />
                    <Route path="/about-us" element={<Navigate to="/page/about-us" replace />} />
                    <Route path="/about" element={<Navigate to="/page/about-us" replace />} />
                    <Route path="/contact-us" element={<Navigate to="/page/contact-us" replace />} />
                    <Route path="/contact" element={<Navigate to="/page/contact-us" replace />} />
                    <Route path="/install" element={<Install />} />

                    {/* Admin Routes */}
                    <Route path="/admin/login" element={<AdminLogin />} />
                    <Route path="/admin/reset-password" element={<AdminResetPassword />} />
                    <Route
                      path="/admin"
                      element={
                        <ProtectedRoute>
                          <AdminDashboard />
                        </ProtectedRoute>
                      }
                    />
                    <Route
                      path="/admin/products"
                      element={
                        <ProtectedRoute>
                          <AdminProducts />
                        </ProtectedRoute>
                      }
                    />
                    <Route
                      path="/admin/products/new"
                      element={
                        <ProtectedRoute>
                          <AdminProductEditor />
                        </ProtectedRoute>
                      }
                    />
                    <Route
                      path="/admin/products/:id/edit"
                      element={
                        <ProtectedRoute>
                          <AdminProductEditor />
                        </ProtectedRoute>
                      }
                    />
                    <Route
                      path="/admin/orders"
                      element={
                        <ProtectedRoute>
                          <AdminOrders />
                        </ProtectedRoute>
                      }
                    />
                    <Route
                      path="/admin/orders/:id"
                      element={
                        <ProtectedRoute>
                          <AdminOrderDetail />
                        </ProtectedRoute>
                      }
                    />
                    <Route
                      path="/admin/customers"
                      element={
                        <ProtectedRoute>
                          <AdminCustomers />
                        </ProtectedRoute>
                      }
                    />
                    <Route
                      path="/admin/banners"
                      element={
                        <ProtectedRoute>
                          <AdminBanners />
                        </ProtectedRoute>
                      }
                    />
                    <Route
                      path="/admin/categories"
                      element={
                        <ProtectedRoute>
                          <AdminCategories />
                        </ProtectedRoute>
                      }
                    />
                    <Route
                      path="/admin/brands"
                      element={
                        <ProtectedRoute>
                          <AdminBrands />
                        </ProtectedRoute>
                      }
                    />
                    <Route
                      path="/admin/settings"
                      element={
                        <ProtectedRoute requireAdmin>
                          <AdminSettings />
                        </ProtectedRoute>
                      }
                    />
                    <Route path="/admin/couriers" element={<Navigate to="/admin/settings?tab=couriers" replace />} />
                    <Route path="/admin/webhook-logs" element={<Navigate to="/admin/settings?tab=webhook-logs" replace />} />
                    <Route path="/admin/sms-logs" element={<Navigate to="/admin/settings?tab=sms-logs" replace />} />
                    <Route
                      path="/admin/inventory"
                      element={
                        <ProtectedRoute>
                          <AdminInventory />
                        </ProtectedRoute>
                      }
                    />
                    <Route
                      path="/admin/menus"
                      element={
                        <ProtectedRoute requireAdmin>
                          <AdminMenus />
                        </ProtectedRoute>
                      }
                    />
                    <Route
                      path="/admin/meta-events"
                      element={
                        <ProtectedRoute>
                          <AdminMetaEvents />
                        </ProtectedRoute>
                      }
                    />
                    <Route
                      path="/admin/landing-pages"
                      element={
                        <ProtectedRoute>
                          <AdminLandingPages />
                        </ProtectedRoute>
                      }
                    />
                    <Route
                      path="/admin/landing-pages/templates"
                      element={
                        <ProtectedRoute>
                          <AdminLandingTemplates />
                        </ProtectedRoute>
                      }
                    />
                    <Route
                      path="/admin/landing-pages/performance"
                      element={
                        <ProtectedRoute>
                          <AdminLandingPerformance />
                        </ProtectedRoute>
                      }
                    />
                    <Route
                      path="/admin/landing-pages/settings"
                      element={
                        <ProtectedRoute>
                          <AdminLandingSettings />
                        </ProtectedRoute>
                      }
                    />
                    <Route
                      path="/admin/landing-pages/:id"
                      element={
                        <ProtectedRoute>
                          <AdminLandingEditor />
                        </ProtectedRoute>
                      }
                    />
                    <Route
                      path="/admin/coupons"
                      element={
                        <ProtectedRoute>
                          <AdminCoupons />
                        </ProtectedRoute>
                      }
                    />
                    <Route
                      path="/admin/reviews"
                      element={
                        <ProtectedRoute>
                          <AdminReviews />
                        </ProtectedRoute>
                      }
                    />
                    <Route
                      path="/admin/content"
                      element={
                        <ProtectedRoute requireAdmin>
                          <AdminContentManager />
                        </ProtectedRoute>
                      }
                    />
                    <Route
                      path="/admin/pages"
                      element={
                        <ProtectedRoute requireAdmin>
                          <AdminStaticPages />
                        </ProtectedRoute>
                      }
                    />
                    <Route
                      path="/admin/accounting"
                      element={
                        <ProtectedRoute requireAdmin>
                          <AdminAccounting />
                        </ProtectedRoute>
                      }
                    />
                    <Route
                      path="/admin/income"
                      element={
                        <ProtectedRoute requireAdmin>
                          <AdminIncome />
                        </ProtectedRoute>
                      }
                    />
                    <Route
                      path="/admin/expenses"
                      element={
                        <ProtectedRoute requireAdmin>
                          <AdminExpenses />
                        </ProtectedRoute>
                      }
                    />
                    <Route
                      path="/admin/reports"
                      element={
                        <ProtectedRoute requireAdmin>
                          <AdminReports />
                        </ProtectedRoute>
                      }
                    />
                    <Route
                      path="/admin/team"
                      element={
                        <ProtectedRoute requiredPermission="team.manage">
                          <AdminTeamManagement />
                        </ProtectedRoute>
                      }
                    />
                    <Route
                      path="/admin/roles"
                      element={
                        <ProtectedRoute requiredPermission="team.manage">
                          <AdminRolesPermissions />
                        </ProtectedRoute>
                      }
                    />
                    <Route
                      path="/admin/activity-log"
                      element={
                        <ProtectedRoute requiredPermission="activity_log.view">
                          <AdminActivityLog />
                        </ProtectedRoute>
                      }
                    />
                    <Route
                      path="/admin/profile"
                      element={
                        <ProtectedRoute>
                          <AdminMyProfile />
                        </ProtectedRoute>
                      }
                    />
                    <Route path="*" element={<NotFound />} />
                  </Routes>
                </Suspense>
                </AppErrorBoundary>
              </BrowserRouter>
          </ThemeProvider>
        </CartProvider>
      </LanguageProvider>
    </AuthProvider>
  </QueryClientProvider>
);

export default App;
