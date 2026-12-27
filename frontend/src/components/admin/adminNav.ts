import type { LucideIcon } from 'lucide-react';
import { REPORT_GROUPS, REPORT_PAGES } from './reports/reportPages';
import {
  LayoutDashboard, ShoppingCart, Package, Users, Megaphone, BarChart3, Wallet, Store, Settings,
  ScrollText, UsersRound, LayoutTemplate,
} from 'lucide-react';

/**
 * One menu for the desktop sidebar and the mobile drawer.
 *
 * Every page and settings tab that had a menu entry before the redesign is listed here
 * (plus Inventory Alerts, which had a page but no entry). `perm` hides an item from staff
 * without that permission, exactly as the old sidebar did.
 */
export interface AdminNavItem {
  title: string;
  url: string;
  perm?: string;
  /** Show the new-orders count next to this item. */
  pendingBadge?: boolean;
  /** Another live count next to this item. */
  badge?: 'incomplete';
  /** Opens in a new tab (the storefront). */
  external?: boolean;
  /** A small heading shown above this item (it starts a new section of the sub-menu). */
  section?: string;
}

export interface AdminNavGroup {
  key: string;
  title: string;
  icon: LucideIcon;
  /** A single link without a sub-menu. */
  url?: string;
  items?: AdminNavItem[];
  pendingBadge?: boolean;
}

export const ADMIN_NAV: AdminNavGroup[] = [
  { key: 'dashboard', title: 'Dashboard', icon: LayoutDashboard, url: '/admin' },
  {
    key: 'orders', title: 'Orders', icon: ShoppingCart, pendingBadge: true,
    // Views only; the work queues (follow-up, ready to ship, in transit…) are on the Orders page itself.
    items: [
      { title: 'All Orders', url: '/admin/orders' },
      { title: 'New Orders', url: '/admin/orders?stage=new', pendingBadge: true },
      { title: 'Incomplete', url: '/admin/orders?tab=abandoned', badge: 'incomplete' },
      { title: 'Trash', url: '/admin/orders?tab=trash' },
      { title: 'Create Order', url: '/admin/orders?create=1' },
    ],
  },
  {
    key: 'products', title: 'Products', icon: Package,
    items: [
      { title: 'All Products', url: '/admin/products' },
      { title: 'Add Product', url: '/admin/products/new' },
      { title: 'Categories', url: '/admin/categories' },
      { title: 'Brands', url: '/admin/brands' },
      { title: 'Colors', url: '/admin/settings?tab=colors' },
      { title: 'Inventory', url: '/admin/inventory' },
      { title: 'Purchasing', url: '/admin/purchasing', perm: 'accounting.view' },
      { title: 'Reviews', url: '/admin/reviews' },
      { title: 'Coupons', url: '/admin/coupons' },
    ],
  },
  {
    key: 'landing', title: 'Landing Pages', icon: LayoutTemplate,
    items: [
      { title: 'All Pages', url: '/admin/landing-pages', perm: 'landing.view' },
      { title: 'New Page', url: '/admin/landing-pages?new=1', perm: 'landing.manage' },
      { title: 'Templates', url: '/admin/landing-pages/templates', perm: 'landing.view' },
      { title: 'Performance', url: '/admin/landing-pages/performance', perm: 'landing.view' },
      { title: 'Settings & AI', url: '/admin/landing-pages/settings', perm: 'landing.view' },
    ],
  },
  {
    key: 'customers', title: 'Customers', icon: Users,
    items: [
      { title: 'All Customers', url: '/admin/customers' },
      { title: 'Trash', url: '/admin/customers?tab=trash' },
    ],
  },
  {
    key: 'marketing', title: 'Marketing', icon: Megaphone,
    items: [
      { title: 'Offers', url: '/admin/offers' },
      { title: 'Meta Pixel & CAPI', url: '/admin/settings?tab=meta-tracking', perm: 'settings.view', section: 'Meta' },
      { title: 'Meta events', url: '/admin/meta-events' },
      { title: 'Google Analytics 4', url: '/admin/settings?tab=ga4', perm: 'settings.view', section: 'Google' },
      { title: 'Google Ads', url: '/admin/settings?tab=google-ads', perm: 'settings.view' },
      { title: 'Google Tag Manager', url: '/admin/settings?tab=gtm', perm: 'settings.view' },
      { title: 'TikTok Pixel & API', url: '/admin/settings?tab=tiktok', perm: 'settings.view', section: 'TikTok' },
      { title: 'Campaign tags (UTM)', url: '/admin/settings?tab=utm', perm: 'settings.view', section: 'Other' },
      { title: 'Microsoft Clarity', url: '/admin/settings?tab=clarity', perm: 'settings.view' },
    ],
  },
  {
    key: 'analytics', title: 'Analytics', icon: BarChart3,
    // The report pages live here (no second menu inside the page); the list is shared with Reports.tsx.
    items: [
      ...REPORT_GROUPS.flatMap((g) => g.items.map((r, n): AdminNavItem => ({
        title: r.label, url: `/admin/reports?tab=${r.key}`, perm: 'accounting.view', ...(n === 0 ? { section: g.title } : {}),
      }))),
      { title: 'Accounting Overview', url: '/admin/accounting', perm: 'accounting.view', section: 'Accounting' },
    ],
  },
  {
    key: 'finance', title: 'Finance', icon: Wallet,
    items: [
      { title: 'Income', url: '/admin/income', perm: 'accounting.view' },
      { title: 'Expenses', url: '/admin/expenses', perm: 'accounting.view' },
    ],
  },
  {
    key: 'store', title: 'Online Store', icon: Store,
    items: [
      { title: 'Homepage', url: '/admin/content', perm: 'content.view' },
      { title: 'Banners', url: '/admin/banners', perm: 'content.view' },
      { title: 'Popups', url: '/admin/popups', perm: 'content.view' },
      { title: 'Footer', url: '/admin/content?tab=footer', perm: 'content.view' },
      { title: 'Static Pages', url: '/admin/pages', perm: 'content.view' },
      { title: 'Menus', url: '/admin/menus', perm: 'content.view' },
      { title: 'Redirects', url: '/admin/redirects', perm: 'content.view' },
      { title: 'Theme', url: '/admin/settings?tab=theme', perm: 'settings.view' },
      { title: 'Branding', url: '/admin/settings?tab=branding', perm: 'settings.view' },
      { title: 'View Store', url: '/', external: true },
    ],
  },
  {
    key: 'settings', title: 'Settings', icon: Settings,
    items: [
      { title: 'Store Info', url: '/admin/settings?tab=site-info', perm: 'settings.view' },
      { title: 'Shipping', url: '/admin/settings?tab=shipping', perm: 'settings.view' },
      { title: 'Delivery & Guarantee', url: '/admin/settings?tab=purchase-info', perm: 'settings.view' },
      { title: 'Payment Gateway', url: '/admin/settings?tab=payment', perm: 'settings.view' },
      { title: 'Advance Payment', url: '/admin/settings?tab=advance-payment', perm: 'settings.view' },
      { title: 'Recovery Messages', url: '/admin/settings?tab=recovery', perm: 'settings.view' },
      { title: 'Sign-in Security', url: '/admin/settings?tab=security', perm: 'settings.view' },
      { title: 'Backups', url: '/admin/settings?tab=backups', perm: 'settings.view' },
      { title: 'Risk Advice', url: '/admin/settings?tab=risk', perm: 'settings.view' },
      { title: 'Order Team', url: '/admin/settings?tab=order-team', perm: 'settings.view' },
      { title: 'Order Limits', url: '/admin/settings?tab=order-limits', perm: 'settings.view' },
      { title: 'Couriers', url: '/admin/settings?tab=couriers', perm: 'settings.view' },
      { title: 'SMS', url: '/admin/settings?tab=sms', perm: 'settings.view' },
      { title: 'WhatsApp', url: '/admin/settings?tab=whatsapp', perm: 'settings.view' },
      { title: 'E-mail', url: '/admin/settings?tab=email', perm: 'settings.view' },
      { title: 'Admin Notifications', url: '/admin/settings?tab=admin-notifications', perm: 'settings.view' },
      { title: 'Inventory Alerts', url: '/admin/settings?tab=inventory-alerts', perm: 'settings.view' },
      { title: 'Fraud Check', url: '/admin/settings?tab=fraud-check', perm: 'settings.view' },
      { title: 'Blocked Entries', url: '/admin/settings?tab=blocked-entries', perm: 'settings.view' },
    ],
  },
  {
    key: 'logs', title: 'Logs', icon: ScrollText,
    items: [
      { title: 'SMS Logs', url: '/admin/settings?tab=sms-logs', perm: 'settings.view' },
      { title: 'Webhook Logs', url: '/admin/settings?tab=webhook-logs', perm: 'settings.view' },
      { title: 'Activity Log', url: '/admin/activity-log', perm: 'activity_log.view' },
    ],
  },
  {
    key: 'team', title: 'Team', icon: UsersRound,
    items: [
      { title: 'My Profile', url: '/admin/profile' },
      { title: 'Members', url: '/admin/team', perm: 'team.manage' },
      { title: 'Roles & Permissions', url: '/admin/roles', perm: 'team.manage' },
    ],
  },
];

/** Groups and items this user may see; a group with no visible items is hidden. */
export function visibleNav(hasPermission: (p: string) => boolean): AdminNavGroup[] {
  return ADMIN_NAV.map((g) => (g.items ? { ...g, items: g.items.filter((i) => !i.perm || hasPermission(i.perm)) } : g))
    .filter((g) => !g.items || g.items.length > 0);
}

/**
 * Whether a menu link matches the current address. Query links (settings tabs, order queues)
 * match on their own parameter; a plain link matches its path when no more specific sibling does.
 */
export function isNavItemActive(url: string, pathname: string, search: string, siblings: AdminNavItem[] = []): boolean {
  const [path, query] = url.split('?');
  if (pathname !== path) {
    // Product editor pages belong to "All Products" (edit) or "Add Product" (new).
    if (path === '/admin/products' && /^\/admin\/products\/[^/]+\/edit$/.test(pathname)) return true;
    // The landing page editor belongs to "All Pages".
    if (path === '/admin/landing-pages' && /^\/admin\/landing-pages\/(?!(?:templates|performance|settings)$)[^/]+$/.test(pathname)) return true;
    return false;
  }
  const current = new URLSearchParams(search);
  if (query) {
    const want = new URLSearchParams(query);
    for (const [k, v] of want) {
      if (current.get(k) !== v) {
        // Settings without ?tab opens Store Info.
        if (path === '/admin/settings' && k === 'tab' && v === 'site-info' && !current.get('tab')) continue;
        // Reports without ?tab (or an unknown one) opens Overview.
        if (path === '/admin/reports' && k === 'tab' && v === 'overview' && !REPORT_PAGES.some((r) => r.key === current.get('tab'))) continue;
        return false;
      }
    }
    return true;
  }
  // Plain path: active unless a sibling with a query matches more specifically.
  return !siblings.some((s) => s.url !== url && s.url.startsWith(`${path}?`) && isNavItemActive(s.url, pathname, search));
}

export function isGroupActive(g: AdminNavGroup, pathname: string, search: string): boolean {
  if (g.url) return pathname === g.url;
  return (g.items || []).some((i) => !i.external && isNavItemActive(i.url, pathname, search, g.items));
}
