/**
 * Microsoft Clarity custom events and tags for the order funnel.
 *
 * - Calls are no-ops when Clarity is not loaded (admin pages, staff, no consent, preview hosts).
 * - Never send a name, phone number, address or any other personal detail here.
 */

export type ClarityEventName =
  | 'order_button_click'
  | 'order_form_open'
  | 'order_form_start'
  | 'order_form_error'
  | 'order_form_submit'
  | 'order_success'
  | 'order_failed'
  | 'whatsapp_click'
  | 'messenger_click'
  | 'call_click'
  | 'gallery_open';

export type OrderSource = 'sticky_bar' | 'badge' | 'price_box' | 'inline' | 'cart';

type ClarityFn = (...args: unknown[]) => void;
const clarity = (): ClarityFn | null => {
  if (typeof window === 'undefined') return null;
  const fn = (window as unknown as { clarity?: ClarityFn }).clarity;
  return typeof fn === 'function' ? fn : null;
};

const safe = (fn: () => void) => { try { fn(); } catch { /* tracking must never break the page */ } };

export function clarityEvent(name: ClarityEventName) {
  safe(() => clarity()?.('event', name));
}

export function claritySet(key: string, value: string) {
  if (!value) return;
  safe(() => clarity()?.('set', key, value.slice(0, 200)));
}

/** Keep this session's recording (sampling never drops it). */
export function clarityUpgrade(reason: string) {
  safe(() => clarity()?.('upgrade', reason));
}

/** A tap on any "order" control: which control it was, then the event. */
export function trackOrderButton(source: OrderSource) {
  claritySet('order_source', source);
  clarityEvent('order_button_click');
}

/** Field name only (e.g. "phone"), never the value. */
export function trackOrderFormError(field: string) {
  claritySet('order_form_error_field', field);
  clarityEvent('order_form_error');
}

/** Session tags from the landing URL: UTM values and whether the visit came from an ad. */
export function sessionTagsFromUrl(href: string): Record<string, string> {
  const tags: Record<string, string> = {};
  let url: URL;
  try { url = new URL(href); } catch { return tags; }
  const p = url.searchParams;
  for (const k of ['utm_source', 'utm_campaign', 'utm_content', 'utm_term'] as const) {
    const v = p.get(k);
    if (v) tags[k] = v.slice(0, 200);
  }
  const source = (p.get('utm_source') || '').toLowerCase();
  if (p.has('fbclid') || source === 'facebook' || source === 'fb' || source === 'instagram' || source === 'ig') tags.ad_traffic = 'yes';
  return tags;
}

let sessionTagged = false;
let clicksWatched = false;

/** The kind of contact link a click landed on, if any. */
export function contactClickEvent(href: string): ClarityEventName | null {
  const h = href.trim().toLowerCase();
  if (h.startsWith('tel:')) return 'call_click';
  if (h.includes('wa.me/') || h.includes('whatsapp.com') || h.startsWith('whatsapp:')) return 'whatsapp_click';
  if (h.includes('m.me/') || h.includes('messenger.com') || h.startsWith('fb-messenger:')) return 'messenger_click';
  return null;
}

/** Once Clarity runs on a page: tag the session (once) and watch contact-link taps (once). */
export function startClaritySession() {
  if (typeof window === 'undefined') return;
  if (!sessionTagged) {
    sessionTagged = true;
    for (const [k, v] of Object.entries(sessionTagsFromUrl(window.location.href))) claritySet(k, v);
  }
  if (!clicksWatched) {
    clicksWatched = true;
    document.addEventListener('click', (e) => {
      const a = (e.target as Element | null)?.closest?.('a[href]');
      const ev = a ? contactClickEvent(a.getAttribute('href') || '') : null;
      if (ev) clarityEvent(ev);
    }, { capture: true, passive: true });
  }
}
