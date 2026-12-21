/**
 * One InitiateCheckout and one CheckoutFormComplete per checkout session.
 * A session is the set of products being checked out in this browser tab;
 * closing and reopening the checkout with the same products is the same session.
 */
const KEY = 'zb_meta_checkout_v1';
type Session = { sig: string; id: string; ic?: boolean; cfc?: boolean };
let memory: Session | null = null;

export function checkoutSignature(items: Array<{ productId: string }>): string {
  return [...new Set(items.map(i => i.productId))].sort().join('|');
}
function read(): Session | null {
  try { return JSON.parse(sessionStorage.getItem(KEY) || 'null') as Session | null; } catch { return memory; }
}
function write(s: Session) { memory = s; try { sessionStorage.setItem(KEY, JSON.stringify(s)); } catch { /* memory fallback */ } }

/** Returns the session event ID the first time `kind` is claimed for this cart, otherwise null. */
export function claimCheckoutEvent(sig: string, kind: 'ic' | 'cfc'): string | null {
  if (!sig) return null;
  let s = read();
  if (!s || s.sig !== sig) s = { sig, id: crypto.randomUUID() };
  if (s[kind]) return null;
  s[kind] = true; write(s);
  return `${kind === 'ic' ? 'init' : 'complete'}_${s.id}`;
}
/** A saved order ends the session; the next checkout is new. */
export function endCheckoutSession() { memory = null; try { sessionStorage.removeItem(KEY); } catch { /* ignore */ } }
