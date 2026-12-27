/**
 * The visitor's own IP as an IPv6-capable service sees it (api64.ipify.org answers with IPv6 when the phone has
 * one). Our host is IPv4-only, so the server only sees the operator's shared IPv4 (one address for many phones)
 * while the Pixel reports the phone's IPv6; sending this hint with the server copy lets Meta match the two. The
 * server accepts only a public IPv6 address.
 *
 * Only a real answer is remembered for the session: an IPv6 address, or "this phone has no IPv6" (the service
 * answered with an IPv4 address). A slow or failed lookup is never remembered — it used to be, which left the rest
 * of the session without a hint — and is simply tried again by the next event.
 */
const KEY = 'zb_ip_hint';
const LOOKUP_MS = 6000;
const RETRY_AFTER_MS = 15000;
let memory: string | null | undefined;
let pending: Promise<string | null> | null = null;
let failedAt = 0;

function stored(): string | null | undefined {
  if (memory !== undefined) return memory;
  try { const v = sessionStorage.getItem(KEY); if (v !== null) return (memory = v || null); } catch { /* storage blocked */ }
  return undefined;
}

export function clientIpHint(): Promise<string | null> {
  const known = stored();
  if (known !== undefined) return Promise.resolve(known);
  if (pending) return pending;
  if (failedAt && Date.now() - failedAt < RETRY_AFTER_MS) return Promise.resolve(null);
  const ctl = typeof AbortController === 'undefined' ? null : new AbortController();
  const timer = setTimeout(() => ctl?.abort(), LOOKUP_MS);
  pending = Promise.resolve()
    .then(() => fetch('https://api64.ipify.org?format=json', { credentials: 'omit', signal: ctl?.signal }))
    .then((r) => (r.ok ? r.json() : Promise.reject(new Error('lookup failed'))))
    .then((j: { ip?: unknown } | null) => {
      if (typeof j?.ip !== 'string' || j.ip.length > 45) throw new Error('lookup failed');
      const ip = j.ip.includes(':') ? j.ip : null; // an IPv4 answer: this phone has no IPv6, nothing to add
      memory = ip;
      try { sessionStorage.setItem(KEY, ip ?? ''); } catch { /* memory only */ }
      return ip;
    })
    .catch(() => { failedAt = Date.now(); return null; })
    .finally(() => { clearTimeout(timer); pending = null; });
  return pending;
}

/** The hint if already known (no waiting), for payloads built synchronously. */
export function knownClientIpHint(): string | null {
  return stored() ?? null;
}

/** True once the lookup has a real answer (an IPv6 address, or "no IPv6"): waiting for it again would be pointless. */
export function clientIpHintSettled(): boolean {
  return stored() !== undefined;
}

/** Wait for the hint, but never longer than `ms`. */
export function clientIpHintWithin(ms: number): Promise<string | null> {
  return Promise.race([clientIpHint(), new Promise<null>((r) => setTimeout(() => r(null), ms))]);
}

/** Test helper: forget what was learned. */
export function resetClientIpHintForTests() {
  memory = undefined; pending = null; failedAt = 0;
  try { sessionStorage.removeItem(KEY); } catch { /* none */ }
}
