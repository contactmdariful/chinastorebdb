import { canTrack, onConsentChange } from './consent';
import { productionUrl } from './metaPolicy';
import { claritySet, startClaritySession } from './clarityEvents';

/**
 * Microsoft Clarity (visitor recordings, heatmaps, live traffic) for the storefront only.
 * - Never on /admin (customer data is shown there): stopped the moment an admin page opens.
 * - Follows the site's "Analytics" permission (and Global Privacy Control), like the other trackers.
 * - Form fields are masked by Clarity's default masking.
 * - The project id and on/off switch come from Admin → Marketing → Microsoft Clarity (site setting clarity_config).
 */

type ClarityFn = ((...args: unknown[]) => void) & { q?: unknown[][] };
declare global { interface Window { clarity?: ClarityFn } }

let loaded = false;
let watching = false;
const isAdmin = (path: string) => /^\/admin(?:\/|$)/.test(path);

// A browser where an admin or staff member has signed in: their own store visits are not recorded.
const STAFF_DEVICE_KEY = 'zb_staff_device';
export function markStaffDevice() {
  try { localStorage.setItem(STAFF_DEVICE_KEY, '1'); } catch { /* storage blocked */ }
  if (loaded) window.clarity?.('stop');
}
export function isStaffDevice(): boolean {
  try { return localStorage.getItem(STAFF_DEVICE_KEY) === '1'; } catch { return false; }
}

function load(id: string) {
  const c = ((...args: unknown[]) => { (c.q = c.q || []).push(args); }) as ClarityFn;
  window.clarity = window.clarity || c;
  // The recorder (~30 KB, heavy to run) starts on the first touch, scroll or key, or after 15 s, so it never
  // slows the first screen; calls made before then wait in the queue above.
  const go = () => {
    if (document.querySelector('script[data-clarity-tag]')) return;
    const s = document.createElement('script');
    s.async = true;
    s.dataset.clarityTag = 'true';
    s.src = `https://www.clarity.ms/tag/${encodeURIComponent(id)}`;
    document.head.appendChild(s);
  };
  for (const ev of ['pointerdown', 'touchstart', 'scroll', 'keydown']) window.addEventListener(ev, go, { once: true, passive: true });
  window.setTimeout(go, 15_000);
  loaded = true;
}

let currentId = '';

/** Call on every route change and whenever the saved setting changes. An empty id turns it off. */
export async function syncClarity(pathname: string, projectId: string) {
  currentId = /^[a-z0-9]{6,20}$/i.test(projectId.trim()) ? projectId.trim() : '';
  if (!currentId) {
    if (loaded) window.clarity?.('stop');
    return;
  }
  if (isAdmin(pathname) || isStaffDevice()) {
    if (loaded) window.clarity?.('stop');
    return;
  }
  if (!productionUrl(window.location.href) || !(await canTrack('analytics'))) {
    if (loaded) window.clarity?.('consent', false);
    return;
  }
  if (!loaded) load(currentId);
  else window.clarity?.('start');
  window.clarity?.('consent');
  startClaritySession();
  const slug = /^\/product\/([^/]+)/.exec(pathname)?.[1];
  if (slug) claritySet('product_slug', decodeURIComponent(slug));
  if (!watching) {
    watching = true;
    onConsentChange(() => { void syncClarity(window.location.pathname, currentId); });
  }
}
