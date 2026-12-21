// Pure compatibility helpers: no credentials, database writes or provider transport.
export type Fields = Record<string, unknown>;
const HASH_FIELDS = ['ph', 'em', 'fn', 'ln', 'ct', 'st', 'zp', 'country', 'external_id'] as const;
export function record(value: unknown): Fields {
  return value && typeof value === 'object' && !Array.isArray(value) ? value as Fields : {};
}
export function text(value: unknown, max = 1000): string | undefined {
  return typeof value === 'string' && value.length <= max && value.trim() ? value.trim() : undefined;
}
export function phone(value: unknown): string | undefined {
  const digits = text(value, 40)?.replace(/[০-৯]/g, d => String('০১২৩৪৫৬৭৮৯'.indexOf(d))).replace(/\D/g, '');
  const normalized = digits?.startsWith('880') ? digits : digits?.startsWith('0') ? '88' + digits : digits?.startsWith('1') ? '880' + digits : '';
  return /^8801[3-9][0-9]{8}$/.test(normalized || '') ? normalized : undefined;
}
export async function hash(value: string): Promise<string> {
  const bytes = await crypto.subtle.digest('SHA-256', new TextEncoder().encode(value.trim().toLowerCase()));
  return Array.from(new Uint8Array(bytes), b => b.toString(16).padStart(2, '0')).join('');
}
export function browserId(value: unknown, now = Date.now()): string | undefined {
  const input = text(value, 550);
  const match = input?.match(/^fb\.[12]\.(\d{13})\.([A-Za-z0-9_-]{1,500})$/);
  const at = Number(match?.[1]);
  return match && at > 0 && at <= now && now - at < 90 * 86400_000 ? input : undefined;
}
export function sourceUrl(value: unknown): string | undefined {
  try {
    const url = new URL(text(value, 2048) || '');
    if (url.protocol !== 'https:' || !['chinastorebdb.com', 'www.chinastorebdb.com'].includes(url.hostname) || url.username || url.password || url.port) return undefined;
    if (/^\/(admin|account|dashboard)(\/|$)/.test(url.pathname)) return undefined;
    // Contact values must never be sent in a page query or fragment.
    return url.origin + url.pathname;
  } catch { return undefined; }
}
/** Caller supplies the permission decision; this helper cannot grant consent. */
export async function matchingData(body: Fields, allowed: boolean): Promise<Fields> {
  const legacy = record(body.user_data);
  const plain = { ...legacy, ...record(body.matching_fields) };
  const hashed = record(body.hashed_matching);
  const result: Fields = {};
  for (const key of HASH_FIELDS) {
    // Event-level advertising permission covers visitor identity; the separate
    // matching decision controls contact fields, never fbp/fbc/external_id.
    if (!allowed && key !== 'external_id') continue;
    let value = text(plain[key], 500);
    if (key === 'ph') value = phone(value);
    if (key === 'country' && value) value = 'bd';
    if (['ct', 'st', 'zp'].includes(key) && value) value = value.normalize('NFKC').toLowerCase().replace(/[^\p{L}\p{N}]/gu, '');
    const suppliedHash = text(hashed[key], 64);
    if (value) result[key] = [await hash(value)];
    else if (suppliedHash && /^[a-f0-9]{64}$/i.test(suppliedHash)) result[key] = [suppliedHash.toLowerCase()];
  }
  for (const key of ['fbp', 'fbc']) {
    const value = browserId(legacy[key]);
    if (value) result[key] = value;
  }
  return result;
}
/** No dispatch-time click timestamp and no staff-browser attribution fallback. */
export function originalVisitor(order: Fields, now = Date.now()): Fields {
  const out: Fields = {};
  for (const key of ['fbp', 'fbc']) {
    const value = browserId(order[key], now);
    if (value) out[key] = value;
  }
  const clickAt = typeof order.meta_click_time === 'string' ? Date.parse(order.meta_click_time) : NaN;
  const clickId = text(order.fb_click_id, 500);
  if (!out.fbc && Number.isFinite(clickAt) && clickId && /^[A-Za-z0-9_-]+$/.test(clickId)) {
    const value = browserId(`fb.1.${clickAt}.${clickId}`, now);
    if (value) out.fbc = value;
  }
  const ip = text(order.ip_address, 100);
  const ua = text(order.meta_client_user_agent, 2000);
  if (ip) out.client_ip_address = ip;
  if (ua) out.client_user_agent = ua;
  return out;
}
/** Optional context never participates in checkout validation or business RPC arguments. */
export function checkoutSnapshot(body: Fields, userAgent: string | null): Fields {
  const ctx = record(body.meta_context);
  const url = sourceUrl(ctx.event_source_url || body.event_source_url);
  const at = Number(ctx.click_observed_at);
  return {
    ...(url ? { meta_checkout_url: url } : {}),
    ...(text(userAgent, 2000) ? { meta_client_user_agent: userAgent } : {}),
    ...(Number.isSafeInteger(at) && at > 0 && at <= Date.now() && Date.now() - at < 90 * 86400_000 ? { meta_click_time: new Date(at).toISOString() } : {}),
  };
}
export function retain(task: Promise<unknown>): void {
  const guarded = task.catch(() => { console.error('META_DISPATCH_E01'); });
  const runtime = (globalThis as unknown as { EdgeRuntime?: { waitUntil(task: Promise<unknown>): void } }).EdgeRuntime;
  try { runtime?.waitUntil(guarded); } catch { /* Never throw into essential checkout. */ }
}