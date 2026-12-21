/**
 * The visitor's own IP as an IPv6-capable service sees it (api64.ipify.org answers with IPv6 when the phone has
 * one). Our host is IPv4-only, so the server only sees the operator's shared IPv4 while the Pixel reports the
 * phone's IPv6; sending this hint with the server copy lets Meta match the two. One lookup per session, at most
 * 1.5 s, never blocks an event; the server accepts only a public IPv6 address.
 */
const KEY = 'zb_ip_hint';
let memory: string | null | undefined;
let pending: Promise<string | null> | null = null;

function stored(): string | null | undefined {
  if (memory !== undefined) return memory;
  try { const v = sessionStorage.getItem(KEY); if (v !== null) return (memory = v || null); } catch { /* storage blocked */ }
  return undefined;
}

export function clientIpHint(): Promise<string | null> {
  const known = stored();
  if (known !== undefined) return Promise.resolve(known);
  pending ??= Promise.race([
    Promise.resolve().then(() => fetch('https://api64.ipify.org?format=json', { credentials: 'omit' })).then((r) => (r.ok ? r.json() : null)),
    new Promise<null>((r) => setTimeout(() => r(null), 1500)),
  ])
    .then((j: { ip?: unknown } | null) => (typeof j?.ip === 'string' && j.ip.includes(':') && j.ip.length <= 45 ? j.ip : null))
    .catch(() => null)
    .then((ip) => { memory = ip; try { sessionStorage.setItem(KEY, ip ?? ''); } catch { /* memory only */ } return ip; });
  return pending;
}

/** The hint if already known (no waiting), for payloads built synchronously. */
export function knownClientIpHint(): string | null {
  return stored() ?? null;
}

/** Wait for the hint, but never longer than `ms`. */
export function clientIpHintWithin(ms: number): Promise<string | null> {
  return Promise.race([clientIpHint(), new Promise<null>((r) => setTimeout(() => r(null), ms))]);
}
