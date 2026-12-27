/**
 * Offer popup rules (Online Store → Popups). The server hands out the active popups; the browser decides whether
 * one may show now, because the answer depends on the visitor (page, new or returning, ordered before, closed lately).
 */
export interface PopupRules {
  pages_mode: 'all' | 'home' | 'specific';
  paths: string[];
  audience: 'all' | 'new' | 'returning';
  exclude_buyers: boolean;
  trigger: 'delay' | 'scroll' | 'exit';
  trigger_value: number;
  frequency_days: number;
}

export interface StorefrontPopup extends PopupRules {
  id: string;
  name: string;
  image_desktop: string;
  image_mobile: string;
  alt: string;
  link: string | null;
  /** Page prefixes a popup never shows on (checkout, orders, account, admin). */
  blocked: string[];
}

export interface VisitorContext {
  pathname: string;
  isNewVisitor: boolean;
  hasOrdered: boolean;
  /** When this visitor last closed each popup (ms), by popup id. */
  closedAt: Record<string, number>;
  /** A popup was already shown in this visit. */
  shownThisVisit: boolean;
  now: number;
}

const DAY = 86_400_000;

export const normalizePath = (p: string): string => {
  const path = (p || '/').split('?')[0].split('#')[0];
  return path.length > 1 ? path.replace(/\/+$/, '') || '/' : '/';
};

const matches = (pattern: string, path: string): boolean => {
  const want = normalizePath(pattern.replace(/\*$/, ''));
  return pattern.endsWith('*') ? path === want || path.startsWith(want === '/' ? '/' : `${want}/`) : path === want;
};

/** Is this page one the popup may show on? "All pages" leaves out landing pages (ad traffic) and the blocked pages. */
export function pageAllowed(p: Pick<StorefrontPopup, 'pages_mode' | 'paths' | 'blocked'>, pathname: string): boolean {
  const path = normalizePath(pathname);
  if (p.blocked.some((b) => path === b || path.startsWith(b))) return false;
  if (p.pages_mode === 'home') return path === '/';
  if (p.pages_mode === 'specific') return p.paths.some((x) => matches(x, path));
  return !path.startsWith('/lp/');
}

export function audienceAllowed(p: Pick<StorefrontPopup, 'audience' | 'exclude_buyers'>, v: Pick<VisitorContext, 'isNewVisitor' | 'hasOrdered'>): boolean {
  if (p.exclude_buyers && v.hasOrdered) return false;
  if (p.audience === 'new') return v.isNewVisitor;
  if (p.audience === 'returning') return !v.isNewVisitor;
  return true;
}

/** After a close, the popup stays away for frequency_days (0 = it may come back on the next visit). */
export function frequencyAllowed(p: Pick<StorefrontPopup, 'id' | 'frequency_days'>, v: Pick<VisitorContext, 'closedAt' | 'now'>): boolean {
  const last = v.closedAt[p.id];
  if (!last) return true;
  return p.frequency_days > 0 && v.now - last >= p.frequency_days * DAY;
}

/** The first popup (they arrive best priority first) that may show to this visitor on this page; at most one per visit. */
export function pickPopup(popups: StorefrontPopup[], v: VisitorContext): StorefrontPopup | null {
  if (v.shownThisVisit) return null;
  return popups.find((p) => pageAllowed(p, v.pathname) && audienceAllowed(p, v) && frequencyAllowed(p, v)) ?? null;
}

/** Image shapes the admin accepts: width / height of 800×800 or 600×800 (desktop), 600×800 (mobile), within 3%. */
export const POPUP_RATIOS = { square: 1, portrait: 0.75 } as const;
export function imageShapeOk(width: number, height: number, kind: 'desktop' | 'mobile'): boolean {
  if (!(width > 0) || !(height > 0)) return false;
  const r = width / height;
  const near = (target: number) => Math.abs(r - target) / target <= 0.03;
  return kind === 'desktop' ? near(POPUP_RATIOS.square) || near(POPUP_RATIOS.portrait) : near(POPUP_RATIOS.portrait);
}
