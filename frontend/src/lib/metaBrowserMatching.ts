/** Normalized customer data lives only in memory; device persistence contains hashes only. */
export { normalizeCustomer, splitName, districtFromAddress } from '../../.lovable/staging/meta-phase2/functions/_shared/metaCustomer';
export type { CheckoutCustomer } from '../../.lovable/staging/meta-phase2/functions/_shared/metaCustomer';
export const MATCH_KEY = 'zb_meta_match_v1';
const MAX_AGE_MS = 180 * 86400_000;
export const MATCH_FIELDS = ['ph','em','fn','ln','ct','st','zp','country','external_id'] as const;
export interface HashedMatching { ph?: string; em?: string; fn?: string; ln?: string; ct?: string; st?: string; zp?: string; country?: string; external_id?: string }
export async function sha256Hex(value: string): Promise<string> {
  const buf = await crypto.subtle.digest('SHA-256', new TextEncoder().encode(value));
  return Array.from(new Uint8Array(buf)).map(b => b.toString(16).padStart(2, '0')).join('');
}

export async function hashFields(plain: Record<string, string>): Promise<HashedMatching> {
  const out: HashedMatching = {};
  for (const k of MATCH_FIELDS) if (plain[k]) out[k] = await sha256Hex(plain[k]);
  return out;
}

export function readStoredMatching(): HashedMatching | null {
  try {
    const saved = JSON.parse(localStorage.getItem(MATCH_KEY) || 'null') as { at: number; v: HashedMatching } | null;
    if (!saved || typeof saved.at !== 'number' || saved.at > Date.now() || Date.now() - saved.at > MAX_AGE_MS) return null;
    const v: HashedMatching = {};
    for (const k of MATCH_FIELDS) { const h = saved.v?.[k]; if (typeof h === 'string' && /^[a-f0-9]{64}$/.test(h)) v[k] = h; }
    return v;
  } catch { return null; }
}

export function storeMatching(v: HashedMatching) {
  try { localStorage.setItem(MATCH_KEY, JSON.stringify({ at: Date.now(), v })); } catch { /* storage optional */ }
}

export function clearStoredMatching(keepExternalId = true) {
  const current = readStoredMatching();
  try {
    if (keepExternalId && current?.external_id) localStorage.setItem(MATCH_KEY, JSON.stringify({ at: Date.now(), v: { external_id: current.external_id } }));
    else localStorage.removeItem(MATCH_KEY);
  } catch { /* storage optional */ }
}
