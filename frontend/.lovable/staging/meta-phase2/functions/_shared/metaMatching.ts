import { phoneE164 } from './metaPolicy.ts';
import { normalizeCustomer } from './metaCustomer.ts';
export const HASHED_FIELDS = ['ph','em','fn','ln','ct','st','zp','country','external_id'] as const;
const BROWSER_ID_TTL = 90 * 86400_000;
export function validMetaBrowserId(raw:unknown, now=Date.now()):string|undefined{
 const value=typeof raw==='string'?raw:undefined;
 const m=value?.match(/^fb\.[12]\.(\d{13})\.([A-Za-z0-9_-]{1,500})$/);
 const at=Number(m?.[1]);return m&&at>0&&at<=now&&now-at<BROWSER_ID_TTL?value:undefined;
}

/** Supported, consented first-party fields only; never infer geography from free-form address. */
export interface MatchingContext {
  ph?: string; em?: string; fn?: string; ln?: string; ct?: string; st?: string;
  zp?: string; country?: string; external_id?: string; db?: string; ge?: string;
  fbp?: string; fbc?: string; client_ip_address?: string; client_user_agent?: string;
  fbclid?: string; click_observed_at?: number;
  hashed_fields?: Partial<Record<typeof HASHED_FIELDS[number],string>>;
}
const text = (value: unknown, max = 200): string | undefined => {
  if (typeof value !== 'string' || value.length > max || /[\u0000-\u001f\u007f]/.test(value)) return undefined;
  return value.normalize('NFKC').trim() || undefined;
};
const letters = (value: unknown) => text(value)?.toLowerCase().replace(/[^\p{L}\p{M}]/gu, '') || undefined;
const digits = (value: string) => value.replace(/[০-৯]/g, d => String('০১২৩৪৫৬৭৮৯'.indexOf(d)));
const COUNTRIES = new Set('AD AE AF AG AI AL AM AO AQ AR AS AT AU AW AX AZ BA BB BD BE BF BG BH BI BJ BL BM BN BO BQ BR BS BT BV BW BY BZ CA CC CD CF CG CH CI CK CL CM CN CO CR CU CV CW CX CY CZ DE DJ DK DM DO DZ EC EE EG EH ER ES ET FI FJ FK FM FO FR GA GB GD GE GF GG GH GI GL GM GN GP GQ GR GS GT GU GW GY HK HM HN HR HT HU ID IE IL IM IN IO IQ IR IS IT JE JM JO JP KE KG KH KI KM KN KP KR KW KY KZ LA LB LC LI LK LR LS LT LU LV LY MA MC MD ME MF MG MH MK ML MM MN MO MP MQ MR MS MT MU MV MW MX MY MZ NA NC NE NF NG NI NL NO NP NR NU NZ OM PA PE PF PG PH PK PL PM PN PR PS PT PW PY QA RE RO RS RU RW SA SB SC SD SE SG SH SI SJ SK SL SM SN SO SR SS ST SV SX SY SZ TC TD TF TG TH TJ TK TL TM TN TO TR TT TV TW TZ UA UG UM US UY UZ VA VC VE VG VI VN VU WF WS YE YT ZA ZM ZW'.toLowerCase().split(' '));

export function validVisitorIp(raw: unknown): string | undefined {
  const ip = text(raw, 45);
  if (!ip || ip === '0.0.0.0' || ip === '::' || ip === '::1') return undefined;
  if (/^\d{1,3}(\.\d{1,3}){3}$/.test(ip)) {
    const octets = ip.split('.').map(Number);
    if (octets.some(n => n > 255)) return undefined;
    const [a, b] = octets;
    // Private, loopback, link-local, CGNAT and multicast are proxy/internal, never the visitor.
    if (a === 0 || a === 10 || a === 127 || a >= 224 || (a === 169 && b === 254) || (a === 172 && b >= 16 && b <= 31) || (a === 192 && b === 168) || (a === 100 && b >= 64 && b <= 127)) return undefined;
    return octets.join('.');
  }
  if (!/^[0-9a-f:.]+$/i.test(ip) || !ip.includes(':')) return undefined;
  try {
    const host = new URL(`http://[${ip}]/`).hostname.slice(1, -1);
    if (/^(fe[89ab]|f[cd]|ff)/i.test(host)) return undefined;
    return host;
  } catch { return undefined; }
}

export function normalizeMatching(raw: MatchingContext): MatchingContext {
  const result: MatchingContext = {};
  const phone = text(raw.ph, 30);
  if (phone && /^[+০-৯\d\s().-]+$/.test(phone)) { const ph = phoneE164(phone); if (ph) result.ph = ph; }
  const email = text(raw.em, 254)?.toLowerCase();
  // Preserve dots/+suffixes: changing mailbox identity is not normalization.
  if (email && /^[a-z0-9.!#$%&'*+/=?^_`{|}~-]+@[a-z0-9](?:[a-z0-9-]*[a-z0-9])?(?:\.[a-z0-9](?:[a-z0-9-]*[a-z0-9])?)+$/.test(email)) result.em = email;
  for (const key of ['fn', 'ln', 'ct', 'st'] as const) {
    const value = letters(raw[key]); if (value) result[key] = value;
  }
  const postal = text(raw.zp, 20);
  if (postal) { const value = digits(postal).toLowerCase().replace(/[\s-]/g, ''); if (/^[a-z0-9]{2,12}$/.test(value)) result.zp = value; }
  const country = text(raw.country, 2)?.toLowerCase();
  if (country && COUNTRIES.has(country)) result.country = country;
  if (result.country === 'us' && result.zp && /^\d{9}$/.test(result.zp)) result.zp = result.zp.slice(0, 5);
  // External IDs are opaque and case-sensitive. Hash exactly, consistently.
  const external = text(raw.external_id, 200); if (external) result.external_id = external;
  const birth = text(raw.db, 10)?.replace(/-/g, '');
  if (birth && /^\d{8}$/.test(birth)) {
    const year = Number(birth.slice(0, 4)), month = Number(birth.slice(4, 6)), day = Number(birth.slice(6));
    const date = new Date(Date.UTC(year, month - 1, day));
    if (year >= 1900 && date.getUTCFullYear() === year && date.getUTCMonth() === month - 1 && date.getUTCDate() === day) result.db = birth;
  }
  const gender = text(raw.ge, 1)?.toLowerCase(); if (gender === 'f' || gender === 'm') result.ge = gender;
  const ip = validVisitorIp(raw.client_ip_address); if (ip) result.client_ip_address = ip;
  const ua = text(raw.client_user_agent, 1000); if (ua) result.client_user_agent = ua;
  const click=text(raw.fbclid,500);
  if(click&&/^[a-zA-Z0-9_-]{1,500}$/.test(click)&&Number.isSafeInteger(raw.click_observed_at)&&Number(raw.click_observed_at)>0){
    result.fbclid=click;result.click_observed_at=raw.click_observed_at;
  }
  // Optional visitor identifiers; no browser cookie dependency and no fabricated defaults.
  const fbp=validMetaBrowserId(raw.fbp);if(fbp)result.fbp=fbp;
  const fbc=validMetaBrowserId(raw.fbc);if(fbc)result.fbc=fbc;
  if(raw.hashed_fields&&typeof raw.hashed_fields==='object'){
   const hashes:MatchingContext['hashed_fields']={};
   for(const key of HASHED_FIELDS){const h=raw.hashed_fields[key];if(typeof h==='string'&&/^[a-f0-9]{64}$/.test(h))hashes[key]=h;}
   if(Object.keys(hashes).length)result.hashed_fields=hashes;
  }
  return result;
}

export function firstPartyMatching(order: Record<string, unknown>, customer: Record<string, unknown> = {}, original: MatchingContext = {}): MatchingContext {
  const fields=normalizeCustomer({name:text(order.customer_name),phone:text(order.customer_phone,30),address:text(order.customer_address,1000),shippingZone:text(order.shipping_zone)});
  return normalizeMatching({
    ...fields,
    ...original,
    ph: original.ph || fields.ph,
    fn: original.fn || fields.fn, ln: original.ln || fields.ln,
    em: original.em || text(customer.email, 254),
    ct: original.ct || fields.ct || text(customer.city),
    // customers.area is a locality, NOT a state; no area→st or address parsing.
    st: original.st || fields.st, zp: original.zp || fields.zp, country: original.country || fields.country,
    external_id: original.external_id || text(order.customer_id),
  });
}