/**
 * Which link brought this visitor: the ad link's own tags (utm_*, campaign/adset/ad ids), whether an ad click id was
 * present (not its value), and the referring site's host. Kept in this browser for 30 days, the last tagged visit wins.
 * Sent with an order so the admin can see which ad / channel it came from. No personal data.
 */
const KEY = 'zb_src';
const TTL = 30 * 24 * 60 * 60_000;
const TAGS = ['utm_source', 'utm_medium', 'utm_campaign', 'utm_content', 'utm_term', 'campaign_id', 'adset_id', 'ad_id'] as const;
const CLICKS = ['fbclid', 'gclid', 'ttclid'] as const;

export type VisitSource = Partial<Record<(typeof TAGS)[number], string>> & Partial<Record<(typeof CLICKS)[number], boolean>> & { referrer?: string; at: number };

// eslint-disable-next-line no-control-regex
const clean = (v: string | null) => (v ?? '').replace(/[\u0000-\u001f\u007f]/g, '').trim().slice(0, 200);

export function readVisit(search: string, referrer: string, ownHost: string, now = Date.now()): VisitSource | null {
  const p = new URLSearchParams(search);
  const out: VisitSource = { at: now };
  let tagged = false;
  for (const k of TAGS) { const v = clean(p.get(k)); if (v) { out[k] = v; tagged = true; } }
  for (const k of CLICKS) if (p.get(k)) { out[k] = true; tagged = true; }
  let host = '';
  try { host = referrer ? new URL(referrer).hostname.toLowerCase() : ''; } catch { host = ''; }
  if (host && host !== ownHost && !host.endsWith(`.${ownHost}`)) out.referrer = host.slice(0, 120);
  return tagged || out.referrer ? out : null;
}

function load(now: number): VisitSource | null {
  try {
    const v = JSON.parse(localStorage.getItem(KEY) || 'null') as VisitSource | null;
    return v && typeof v.at === 'number' && now - v.at < TTL ? v : null;
  } catch { return null; }
}

const isTagged = (v: VisitSource) => TAGS.some((k) => v[k]) || CLICKS.some((k) => v[k]);

/** Call on every page load. A tagged visit replaces the saved one; a plain referral only fills an empty slot. */
export function captureVisit(loc: Pick<Location, 'search' | 'hostname'> = window.location, referrer = document.referrer, now = Date.now()): VisitSource | null {
  const found = readVisit(loc.search, referrer, loc.hostname.toLowerCase(), now);
  const saved = load(now);
  if (!found) return saved;
  if (!isTagged(found) && saved) return saved;
  try { localStorage.setItem(KEY, JSON.stringify(found)); } catch { /* storage blocked: the order still gets this page's tags */ }
  return found;
}

/** What to send with an order: this page's own tags if it has any, else the saved visit. */
export function visitSourceForOrder(): Omit<VisitSource, 'at'> | null {
  try {
    const now = captureVisit();
    if (!now) return null;
    const { at: _at, ...rest } = now; // eslint-disable-line @typescript-eslint/no-unused-vars
    return rest;
  } catch { return null; }
}

/** Labels for the channels the server decides (orders.src_channel). */
export const CHANNEL_LABEL: Record<string, string> = {
  facebook_ad: 'Facebook ad', facebook: 'Facebook', instagram: 'Instagram', google_ad: 'Google ad', google: 'Google',
  tiktok_ad: 'TikTok ad', tiktok: 'TikTok', youtube: 'YouTube', messenger: 'Messenger', whatsapp: 'WhatsApp', call: 'Phone call',
  comment: 'Page comment', email: 'Email', sms: 'SMS', referral: 'Other website', direct: 'Direct / unknown', manual: 'Staff (manual)', other: 'Other',
};

/** The sources the Orders list can be filtered by, most useful first. */
export const SOURCE_FILTER_CHANNELS = ['facebook_ad', 'facebook', 'instagram', 'google_ad', 'google', 'tiktok_ad', 'tiktok', 'youtube', 'whatsapp', 'messenger', 'call', 'comment', 'email', 'sms', 'referral', 'manual', 'other', 'direct'] as const;

export const MANUAL_CHANNELS = ['messenger', 'whatsapp', 'call', 'comment', 'manual', 'other'] as const;

/** Which contact channel a link opens, or null. */
export function contactChannel(href: string): 'whatsapp' | 'call' | 'messenger' | null {
  const h = href.trim().toLowerCase();
  if (h.startsWith('tel:')) return 'call';
  if (/^(https?:\/\/)?(wa\.me|api\.whatsapp\.com|chat\.whatsapp\.com|web\.whatsapp\.com)\b|^whatsapp:/.test(h)) return 'whatsapp';
  if (/^(https?:\/\/)?(m\.me|(www\.)?messenger\.com)\b|^fb-messenger:/.test(h)) return 'messenger';
  return null;
}

/** Counts clicks on any WhatsApp / Call / Messenger link on the site (not admin), with this visit's source tags. */
export function watchContactClicks(send: (body: Record<string, unknown>) => void) {
  const on = (e: MouseEvent) => {
    try {
      if (location.pathname.startsWith('/admin')) return;
      const a = (e.target as Element | null)?.closest?.('a[href]') as HTMLAnchorElement | null;
      const ch = a ? contactChannel(a.getAttribute('href') || '') : null;
      if (!ch) return;
      send({ action: 'contact', channel: ch, page: location.pathname.slice(0, 118), source: visitSourceForOrder() });
    } catch { /* never blocks the click */ }
  };
  document.addEventListener('click', on, { capture: true });
  return () => document.removeEventListener('click', on, { capture: true });
}
