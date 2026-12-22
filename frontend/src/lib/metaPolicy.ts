export const BROWSER_EVENTS = ['PageView', 'ViewContent', 'Search', 'AddToCart', 'InitiateCheckout', 'CheckoutFormComplete', 'LandingPageView', 'TimeOnPage', 'ScrollDepth', 'VideoPlay', 'VideoProgress', 'Subscribe'] as const;
export const MAX_ATTEMPTS = 3;
export const RETRY_HORIZON_MS = 24 * 60 * 60_000;
export const NOTICE_VERSION = 'zabely-meta-privacy-2026-11-v1';
export type MetaEventName = typeof BROWSER_EVENTS[number] | 'OrderPlaced' | 'Purchase';
export function productionUrl(raw: unknown): string | null {
  try {
    const u = new URL(String(raw));
    if (u.protocol !== 'https:' || !['chinastorebdb.com', 'www.chinastorebdb.com'].includes(u.hostname) || u.port || u.username || u.password || /^\/admin(?:\/|$)/.test(u.pathname)) return null;
    // Only the ad's own tags (utm_*, fbclid) stay, so Meta sees the landing URL; nothing a visitor typed.
    const keep = [...u.searchParams].filter(([k]) => /^utm_[a-z_]{1,20}$/.test(k) || k === 'fbclid').map(([k, v]) => `${encodeURIComponent(k)}=${encodeURIComponent(v.slice(0, 500))}`);
    return u.origin + u.pathname + (keep.length ? `?${keep.join('&')}` : '');
  } catch { return null; }
}
export function productionOrigin(raw: string | null): boolean {
  return raw === 'https://chinastorebdb.com' || raw === 'https://www.chinastorebdb.com';
}
export function purchaseTransition(before: string, after: string, deleted: boolean, historical: boolean, identityExists: boolean, websiteOrigin = before === 'pending'): boolean {
  return websiteOrigin && ['pending', 'abandoned'].includes(before) && after === 'confirmed' && !deleted && !historical && !identityExists;
}
export interface ConsentEvidence {
  id: string; version: number; advertising: boolean; matching: boolean; withdrawn: boolean;
  gpc: boolean; notice_version: string; expires_at: string;
}
export function canSend(event: ConsentEvidence, latest: ConsentEvidence, now = Date.now()): boolean {
  return event.id === latest.id && event.advertising && latest.advertising && !event.withdrawn && !latest.withdrawn &&
    !event.gpc && !latest.gpc && event.notice_version === NOTICE_VERSION && latest.notice_version === NOTICE_VERSION &&
    Date.parse(event.expires_at) > now && Date.parse(latest.expires_at) > now;
}
export function canMatch(event: ConsentEvidence, latest: ConsentEvidence, now = Date.now()): boolean {
  return canSend(event, latest, now) && event.matching && latest.matching;
}
export function phoneE164(raw: string): string | null {
  const bn = '০১২৩৪৫৬৭৮৯';
  let digits = raw.replace(/[০-৯]/g, d => String(bn.indexOf(d))).replace(/\D/g, '');
  if (digits.startsWith('0')) digits = '880' + digits.slice(1);
  else if (!digits.startsWith('880')) digits = '880' + digits;
  return /^8801[3-9]\d{8}$/.test(digits) ? digits : null;
}
export function nextAttempt(attempts: number, occurredAt: string, now = Date.now()): boolean {
  const age = now - Date.parse(occurredAt);
  return attempts < MAX_ATTEMPTS && age >= 0 && age < RETRY_HORIZON_MS;
}
export function sanitizedResponse(raw: unknown): Record<string, unknown> {
  const r = raw && typeof raw === 'object' ? raw as Record<string, unknown> : {};
  const error = r.error && typeof r.error === 'object' ? r.error as Record<string, unknown> : {};
  // Explicit safe fields only. Never retain provider message/error_user_msg/debug strings or echoed payload.
  return {
    ...(typeof r.events_received === 'number' ? { events_received: r.events_received } : {}),
    ...(typeof error.code === 'number' ? { error_code: error.code } : {}),
    ...(typeof error.error_subcode === 'number' ? { error_subcode: error.error_subcode } : {}),
    ...(typeof error.is_transient === 'boolean' ? { transient: error.is_transient } : {}),
  };
}
export function safeCustomData(raw: unknown): Record<string, unknown> {
  const r = raw && typeof raw === 'object' ? raw as Record<string, unknown> : {};
  const ids = Array.isArray(r.content_ids) ? r.content_ids.filter((v): v is string => typeof v === 'string' && /^[a-zA-Z0-9_-]{1,80}$/.test(v)).slice(0,100) : [];
  const text = (k: string, max: number) => typeof r[k] === 'string' && r[k] ? { [k]: (r[k] as string).slice(0, max) } : {};
  const whole = (k: string, max: number) => Number.isInteger(r[k]) && Number(r[k]) > 0 && Number(r[k]) <= max ? { [k]: r[k] } : {};
  return { ...text('content_name', 150), ...text('content_category', 100), ...text('button_name', 80), ...whole('seconds', 3600), ...whole('percent', 100), ...(typeof r.value === 'number' && Number.isFinite(r.value) && r.value >= 0 ? {value:r.value,currency:'BDT'} : {}), content_ids:ids, content_type:'product', ...(Number.isInteger(r.num_items) && Number(r.num_items)>0 ? {num_items:Math.min(Number(r.num_items),10000)} : {}), ...(typeof r.order_id==='string' && /^[a-zA-Z0-9_-]{1,80}$/.test(r.order_id) ? {order_id:r.order_id} : {}) };
}
