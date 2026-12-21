import { getDeviceId } from './deviceId';
export const CLICK_MAX_AGE_MS = 90 * 86400_000;
type Click = { id: string; at: number };
let clickMemory: Click | null = null;
let fbpMemory: string | undefined;
let visitorDeviceMemory: string | undefined;
const validClick = (v: Click | null, now: number) => v && /^[A-Za-z0-9_-]{1,500}$/.test(v.id) && Number.isSafeInteger(v.at) && v.at > 0 && v.at <= now && now - v.at < CLICK_MAX_AGE_MS;
export function readMetaCookie(name: string): string | undefined {
  try { return document.cookie.split(';').map(s => s.trim()).find(s => s.startsWith(name + '='))?.slice(name.length + 1); } catch { return undefined; }
}
export function validBrowserId(value: string | undefined, now = Date.now()): string | undefined {
  const m = value?.match(/^fb\.[12]\.(\d{13})\.([A-Za-z0-9_-]{1,500})$/);
  const at = Number(m?.[1]);
  return m && at > 0 && at <= now && now - at < CLICK_MAX_AGE_MS ? value : undefined;
}
/** Call only after advertising permission. Cookies are optional, never required. */
export function visitorContext(now = Date.now()): Record<string, string | number> {
  try {
    const incoming = new URL(window.location.href).searchParams.get('fbclid');
    let saved: Click | null = clickMemory;
    try { saved ||= JSON.parse(localStorage.getItem('zb_fbclid') || 'null'); } catch { /* optional */ }
    if (incoming && /^[A-Za-z0-9_-]{1,500}$/.test(incoming) && (!validClick(saved, now) || saved?.id !== incoming)) saved = { id: incoming, at: now };
    if (!validClick(saved, now)) saved = null;
    clickMemory = saved;
    if (saved) { try { localStorage.setItem('zb_fbclid', JSON.stringify(saved)); } catch { /* memory fallback */ } }
    const derived = saved ? `fb.1.${saved.at}.${saved.id}` : undefined;
    const fbc = derived || validBrowserId(readMetaCookie('_fbc'), now);
    if (derived && window.location.protocol === 'https:' && ['chinastorebdb.com', 'www.chinastorebdb.com'].includes(window.location.hostname)) {
      try { document.cookie = `_fbc=${derived}; Max-Age=7776000; Path=/; Domain=chinastorebdb.com; SameSite=Lax; Secure`; } catch { /* CAPI still works without cookies */ }
    }
    // The deferred Pixel has not necessarily created _fbp yet. Establish one shared
    // browser ID before either copy is sent so CAPI and Pixel see the same visitor.
    const fbp = validBrowserId(readMetaCookie('_fbp'), now) || validBrowserId(fbpMemory, now) || `fb.1.${now}.${Math.floor(Math.random()*1e10)}`;
    fbpMemory = fbp;
    if(window.location.protocol==='https:'&&['chinastorebdb.com','www.chinastorebdb.com'].includes(window.location.hostname)){
      try{document.cookie=`_fbp=${fbp}; Max-Age=7776000; Path=/; Domain=chinastorebdb.com; SameSite=Lax; Secure`;}catch{/* memory fallback */}
    }
    visitorDeviceMemory ||= getDeviceId();
    return { external_id: visitorDeviceMemory, fbp, ...(fbc ? { fbc } : {}), ...(saved ? { fbclid: saved.id, click_observed_at: saved.at } : {}) };
  } catch { return {}; }
}
export function clearVisitorContext() {
  clickMemory = null;
  fbpMemory = undefined;
  try { localStorage.removeItem('zb_fbclid'); } catch { /* optional */ }
  try { document.cookie = '_fbc=; Max-Age=0; Path=/; Domain=chinastorebdb.com; SameSite=Lax; Secure'; } catch { /* optional */ }
}