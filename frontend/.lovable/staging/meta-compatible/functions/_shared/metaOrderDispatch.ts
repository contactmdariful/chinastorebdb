import { record, checkoutSnapshot, sourceUrl, browserId, retain, type Fields } from './metaCompatible.ts';
async function signature(key: string, id: string, at: number): Promise<string> {
  const cryptoKey = await crypto.subtle.importKey('raw', new TextEncoder().encode(key), { name: 'HMAC', hash: 'SHA-256' }, false, ['sign']);
  const signed = await crypto.subtle.sign('HMAC', cryptoKey, new TextEncoder().encode(`${id}|${at}`));
  return Array.from(new Uint8Array(signed), b => b.toString(16).padStart(2, '0')).join('');
}
export async function verifiedDispatch(body: Fields, key: string): Promise<boolean> {
  const at = Number(body.event_time);
  if (typeof body.event_id !== 'string' || !/^order_[0-9a-f-]{36}$/i.test(body.event_id) || !Number.isSafeInteger(at) || Math.abs(Date.now() / 1000 - at) > 300) return false;
  const supplied = typeof body.order_dispatch_signature === 'string' ? body.order_dispatch_signature : '';
  const expected = await signature(key, body.event_id, at);
  let diff = supplied.length ^ expected.length;
  for (let i = 0; i < expected.length; i++) diff |= expected.charCodeAt(i) ^ (supplied.charCodeAt(i) || 0);
  return diff === 0;
}
/**
 * True when this checkout request owns the single server OrderPlaced copy. Same answer for the
 * first save and its idempotent retry (same body), so the page skips its own server copy either way.
 * Without a permitted checkout context the server sends nothing and the page keeps the fallback.
 */
export function orderPlacedServerOwned(result: Fields | null, raw: Fields): boolean {
  if (result?.success !== true || typeof result.orderId !== 'string' || !/^[0-9a-f-]{36}$/i.test(result.orderId)) return false;
  return !!sourceUrl(record(raw.meta_context).event_source_url);
}
/** Start only after commit; all optional work lives outside the order/SMS result. */
export function dispatchOrderPlaced(result: Fields | null, raw: Fields, ua: string | null, url: string, anon: string, service: string): void {
  if (result?.idempotent === true || !orderPlacedServerOwned(result, raw)) return;
  const context = record(raw.meta_context);
  const orderId = String(result!.orderId);
  retain((async () => {
    const headers = { 'Content-Type': 'application/json', apikey: service, Authorization: `Bearer ${service}` };
    const snapshot = checkoutSnapshot(raw, ua);
    // The page has already been told the server owns this copy, so a failed snapshot write
    // must not cancel the send; meta-capi falls back to whatever the order row holds.
    try {
      await fetch(`${url}/rest/v1/orders?id=eq.${orderId}&meta_checkout_url=is.null`, {
        method: 'PATCH', headers, body: JSON.stringify(snapshot), signal: AbortSignal.timeout(5000),
      });
    } catch { console.error('META_SNAPSHOT_E01'); }
    const at = Math.floor(Date.now() / 1000);
    const eventId = `order_${orderId}`;
    const visitor: Fields = {};
    for (const k of ['fbp', 'fbc']) { const value = browserId(context[k]); if (value) visitor[k] = value; }
    // Same device identity as the page's Pixel/CFC and the later Purchase (hashed by meta-capi).
    if (typeof context.external_id === 'string' && /^[A-Za-z0-9_-]{8,200}$/.test(context.external_id)) visitor.external_id = context.external_id;
    await fetch(`${url}/functions/v1/meta-capi`, {
      method: 'POST', headers: { 'Content-Type': 'application/json', apikey: anon, Authorization: `Bearer ${anon}` },
      body: JSON.stringify({ event_name: 'OrderPlaced', event_id: eventId, event_time: at,
        order_dispatch_signature: await signature(service, eventId, at),
        event_source_url: snapshot.meta_checkout_url || sourceUrl(context.event_source_url), user_data: visitor,
        matching_fields: context.matching_fields,
        custom_data: { value: result!.total, currency: 'BDT', order_id: result!.orderNumber },
      }), signal: AbortSignal.timeout(8000),
    });
  })());
}