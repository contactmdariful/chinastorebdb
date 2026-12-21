/**
 * Where a visitor came from: utm_* tags and the ad click ids of Google Ads (gclid) and TikTok (ttclid).
 * Saved in this browser for 30 days (last tagged visit wins) so a later order can still be matched to the ad.
 * Only runs when Admin → Marketing → Tracking hub has "UTM" on and the visitor allows Analytics.
 * Meta's own click id (fbclid) is handled by the Meta code and is not touched here.
 */
const KEY = 'zb_attr';
const TTL_MS = 30 * 24 * 60 * 60_000;
const UTM_KEYS = ['utm_source', 'utm_medium', 'utm_campaign', 'utm_content', 'utm_term'] as const;
const CLICK_KEYS = ['gclid', 'ttclid'] as const;

export type Attribution = Partial<Record<(typeof UTM_KEYS)[number] | (typeof CLICK_KEYS)[number], string>> & { at: number; landing?: string };

// eslint-disable-next-line no-control-regex
const clean = (v: string | null) => (v ?? '').replace(/[\u0000-\u001f\u007f]/g, '').trim().slice(0, 200);

/** Reads the tags from a query string. Returns null when the visit carries none. */
export function readAttributionParams(search: string): Omit<Attribution, 'at' | 'landing'> | null {
  const p = new URLSearchParams(search);
  const out: Record<string, string> = {};
  for (const k of [...UTM_KEYS, ...CLICK_KEYS]) {
    const v = clean(p.get(k));
    if (v) out[k] = v;
  }
  return Object.keys(out).length ? out : null;
}

export function getAttribution(now = Date.now()): Attribution | null {
  try {
    const raw = JSON.parse(localStorage.getItem(KEY) || 'null') as Attribution | null;
    if (!raw || typeof raw.at !== 'number' || now - raw.at > TTL_MS) return null;
    return raw;
  } catch { return null; }
}

/** Saves a tagged visit; an untagged one leaves the earlier tags alone. */
export function captureAttribution(search = window.location.search, now = Date.now()): Attribution | null {
  const found = readAttributionParams(search);
  if (!found) return getAttribution(now);
  const next: Attribution = { ...found, at: now, landing: window.location.pathname.slice(0, 200) };
  try { localStorage.setItem(KEY, JSON.stringify(next)); } catch { /* storage blocked: tags still apply to this page */ }
  return next;
}

export function clearAttribution() {
  try { localStorage.removeItem(KEY); } catch { /* optional */ }
}

/** TikTok's browser cookie, which its server API uses to match a server event to a visitor. */
export function tiktokBrowserId(): string | undefined {
  const m = /(?:^|;\s*)_ttp=([^;]+)/.exec(document.cookie);
  return m ? decodeURIComponent(m[1]) : undefined;
}
