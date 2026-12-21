import type { QueryClient } from '@tanstack/react-query';

// Server-made pages (home, product) carry their settings for the first frame; otherwise the copy kept from last visit.
const BOOTSTRAP_MAX_AGE_MS = 30 * 60_000;
const SETTINGS_CACHE_KEY = 'zb-site-settings-v1';
const SETTINGS_QUERY_KEY = ['site-settings-all'];
type SettingRow = { key: string; value: unknown };
const rowsToMap = (rows: SettingRow[]) => Object.fromEntries(rows.map((r) => [r.key, r.value]));
const isRows = (v: unknown): v is SettingRow[] => Array.isArray(v) && v.every((r) => r && typeof r.key === 'string');

/** Remember the public site settings for the next visit (never on admin pages, which may see more). */
export function rememberSiteSettings(map: Record<string, unknown>): void {
  try {
    if (window.location.pathname.startsWith('/admin')) return;
    const text = JSON.stringify({ map, ts: Date.now() });
    if (text.length < 200_000) localStorage.setItem(SETTINGS_CACHE_KEY, text);
  } catch { /* storage blocked or full: just no cache */ }
}

/**
 * The site settings (logo, theme, announcement, shipping…) are ready before the first frame, so the page never
 * shows the built-in defaults and then swaps to the saved ones: from the server-made page when it has them
 * (home, product), else from the copy this browser kept last visit, which is re-checked in the background.
 */
export function seedSiteSettings(queryClient: QueryClient): void {
  if (typeof document === 'undefined' || queryClient.getQueryData(SETTINGS_QUERY_KEY)) return;
  try {
    const el = document.getElementById('__SETTINGS_BOOTSTRAP__');
    if (el?.textContent) {
      const p = JSON.parse(el.textContent);
      if (isRows(p.rows) && Number.isFinite(p.ts) && Date.now() - p.ts <= BOOTSTRAP_MAX_AGE_MS) {
        queryClient.setQueryData(SETTINGS_QUERY_KEY, rowsToMap(p.rows), { updatedAt: p.ts });
        return;
      }
    }
    if (window.location.pathname.startsWith('/admin')) return;
    const saved = JSON.parse(localStorage.getItem(SETTINGS_CACHE_KEY) || 'null');
    if (saved && typeof saved.map === 'object' && saved.map && Number.isFinite(saved.ts)) {
      queryClient.setQueryData(SETTINGS_QUERY_KEY, saved.map, { updatedAt: saved.ts });
      // Shown now, checked right away: an admin change appears as soon as the answer comes, never later than that.
      void queryClient.invalidateQueries({ queryKey: SETTINGS_QUERY_KEY });
    }
  } catch { /* unreadable copy: the normal request fills it in */ }
}

