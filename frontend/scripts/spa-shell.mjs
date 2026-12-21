import { mkdirSync, writeFileSync } from 'node:fs';
import { dirname, resolve } from 'node:path';

// These are empty application shells, NOT snapshots of sessions/cart/order data.
export const SPA_SHELL_ROUTES = [
  '/cart', '/checkout', '/customer/login', '/my-orders', '/payment-success',
  '/payment-cancel', '/order-success', '/install', '/admin',
  ...['login', 'reset-password', 'products', 'orders', 'customers', 'banners',
    'categories', 'brands', 'settings', 'inventory', 'menus', 'reviews',
    'content', 'pages', 'accounting', 'income', 'expenses', 'reports', 'team',
    'roles', 'activity-log', 'couriers', 'webhook-logs', 'sms-logs']
    .map(route => `/admin/${route}`),
];

export function writeSpaShells(distDir, shell) {
  writeFileSync(resolve(distDir, '__app-shell.html'), shell, 'utf8');
  for (const route of SPA_SHELL_ROUTES) {
    const output = resolve(distDir, route.slice(1), 'index.html');
    mkdirSync(dirname(output), { recursive: true });
    writeFileSync(output, shell, 'utf8');
  }
}