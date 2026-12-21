import { phone as phoneE164 } from './metaCompatible.ts';
export interface CheckoutCustomer { name?: string; phone?: string; email?: string; address?: string; shippingZone?: string }

// District → division (all 64 districts). Values are Meta format: lowercase letters only.
const DIVISIONS: Record<string, string[]> = {
  dhaka: ['dhaka', 'faridpur', 'gazipur', 'gopalganj', 'kishoreganj', 'madaripur', 'manikganj', 'munshiganj', 'narayanganj', 'narsingdi', 'rajbari', 'shariatpur', 'tangail'],
  chattogram: ['bandarban', 'brahmanbaria', 'chandpur', 'chattogram', 'cumilla', 'coxsbazar', 'feni', 'khagrachhari', 'lakshmipur', 'noakhali', 'rangamati'],
  rajshahi: ['bogura', 'joypurhat', 'naogaon', 'natore', 'chapainawabganj', 'pabna', 'rajshahi', 'sirajganj'],
  khulna: ['bagerhat', 'chuadanga', 'jashore', 'jhenaidah', 'khulna', 'kushtia', 'magura', 'meherpur', 'narail', 'satkhira'],
  barishal: ['barguna', 'barishal', 'bhola', 'jhalokathi', 'patuakhali', 'pirojpur'],
  sylhet: ['habiganj', 'moulvibazar', 'sunamganj', 'sylhet'],
  rangpur: ['dinajpur', 'gaibandha', 'kurigram', 'lalmonirhat', 'nilphamari', 'panchagarh', 'rangpur', 'thakurgaon'],
  mymensingh: ['jamalpur', 'mymensingh', 'netrokona', 'sherpur'],
};
const DIVISION_OF: Record<string, string> = Object.fromEntries(Object.entries(DIVISIONS).flatMap(([d, list]) => list.map(c => [c, d])));
// Common alternative English spellings → canonical district.
const ALIASES: Record<string, string> = {
  chittagong: 'chattogram', ctg: 'chattogram', comilla: 'cumilla', coxbazar: 'coxsbazar', bogra: 'bogura', jessore: 'jashore',
  barisal: 'barishal', jhalakati: 'jhalokathi', jhalokati: 'jhalokathi', moulvibazaar: 'moulvibazar', maulvibazar: 'moulvibazar',
  netrakona: 'netrokona', nawabganj: 'chapainawabganj', laxmipur: 'lakshmipur', narshingdi: 'narsingdi', khagrachari: 'khagrachhari',
  brahmanbaria: 'brahmanbaria', hobiganj: 'habiganj', chapai: 'chapainawabganj', joypurhat: 'joypurhat', jaipurhat: 'joypurhat',
};
const BANGLA: Record<string, string> = {
  'ঢাকা': 'dhaka', 'ফরিদপুর': 'faridpur', 'গাজীপুর': 'gazipur', 'গাজিপুর': 'gazipur', 'গোপালগঞ্জ': 'gopalganj', 'কিশোরগঞ্জ': 'kishoreganj',
  'মাদারীপুর': 'madaripur', 'মাদারিপুর': 'madaripur', 'মানিকগঞ্জ': 'manikganj', 'মুন্সীগঞ্জ': 'munshiganj', 'মুন্সিগঞ্জ': 'munshiganj',
  'নারায়ণগঞ্জ': 'narayanganj', 'নারায়নগঞ্জ': 'narayanganj', 'নরসিংদী': 'narsingdi', 'নরসিংদি': 'narsingdi', 'রাজবাড়ী': 'rajbari', 'রাজবাড়ি': 'rajbari',
  'শরীয়তপুর': 'shariatpur', 'শরিয়তপুর': 'shariatpur', 'টাঙ্গাইল': 'tangail', 'বান্দরবান': 'bandarban', 'ব্রাহ্মণবাড়িয়া': 'brahmanbaria',
  'চাঁদপুর': 'chandpur', 'চট্টগ্রাম': 'chattogram', 'কুমিল্লা': 'cumilla', 'কক্সবাজার': 'coxsbazar', 'ফেনী': 'feni', 'ফেনি': 'feni',
  'খাগড়াছড়ি': 'khagrachhari', 'লক্ষ্মীপুর': 'lakshmipur', 'লক্ষীপুর': 'lakshmipur', 'নোয়াখালী': 'noakhali', 'নোয়াখালি': 'noakhali',
  'রাঙ্গামাটি': 'rangamati', 'রাঙামাটি': 'rangamati', 'বগুড়া': 'bogura', 'জয়পুরহাট': 'joypurhat', 'নওগাঁ': 'naogaon', 'নাটোর': 'natore',
  'চাঁপাইনবাবগঞ্জ': 'chapainawabganj', 'পাবনা': 'pabna', 'রাজশাহী': 'rajshahi', 'রাজশাহি': 'rajshahi', 'সিরাজগঞ্জ': 'sirajganj',
  'বাগেরহাট': 'bagerhat', 'চুয়াডাঙ্গা': 'chuadanga', 'যশোর': 'jashore', 'ঝিনাইদহ': 'jhenaidah', 'খুলনা': 'khulna', 'কুষ্টিয়া': 'kushtia',
  'মাগুরা': 'magura', 'মেহেরপুর': 'meherpur', 'নড়াইল': 'narail', 'সাতক্ষীরা': 'satkhira', 'বরগুনা': 'barguna', 'বরিশাল': 'barishal',
  'ভোলা': 'bhola', 'ঝালকাঠি': 'jhalokathi', 'পটুয়াখালী': 'patuakhali', 'পিরোজপুর': 'pirojpur', 'হবিগঞ্জ': 'habiganj',
  'মৌলভীবাজার': 'moulvibazar', 'সুনামগঞ্জ': 'sunamganj', 'সিলেট': 'sylhet', 'দিনাজপুর': 'dinajpur', 'গাইবান্ধা': 'gaibandha',
  'কুড়িগ্রাম': 'kurigram', 'লালমনিরহাট': 'lalmonirhat', 'নীলফামারী': 'nilphamari', 'পঞ্চগড়': 'panchagarh', 'রংপুর': 'rangpur',
  'ঠাকুরগাঁও': 'thakurgaon', 'জামালপুর': 'jamalpur', 'ময়মনসিংহ': 'mymensingh', 'নেত্রকোণা': 'netrokona', 'নেত্রকোনা': 'netrokona', 'শেরপুর': 'sherpur',
};

/** The district named in the address; only an unambiguous single match counts. */
export function districtFromAddress(address: string | undefined): string | undefined {
  if (!address) return undefined;
  const found = new Set<string>();
  const text = address.normalize('NFKC');
  for (const [bn, en] of Object.entries(BANGLA)) if (text.includes(bn)) found.add(en);
  const words = text.toLowerCase().replace(/['’`.]/g, '').replace(/[^a-z]+/g, ' ').trim().split(' ').filter(Boolean);
  // Single words and two-word joins ("cox s bazar" → handled by removing apostrophes; "coxs bazar" → coxsbazar).
  const candidates = new Set<string>([...words, ...words.slice(1).map((w, i) => words[i] + w), ...words.slice(2).map((w, i) => words[i] + words[i + 1] + w)]);
  for (const c of candidates) {
    const canonical = DIVISION_OF[c] ? c : ALIASES[c];
    if (canonical) found.add(canonical);
  }
  return found.size === 1 ? [...found][0] : undefined;
}

const NAME_PREFIXES = new Set(['md', 'mohammad', 'mohammed', 'muhammad', 'mohd', 'mst', 'most', 'mosammat', 'mrs', 'mr', 'ms', 'dr', 'মোঃ', 'মো', 'মোহাম্মদ', 'মুহাম্মদ', 'মোসাঃ', 'মোছাঃ', 'মিসেস']);
const letters = (v: string) => v.normalize('NFKC').toLowerCase().replace(/[^\p{L}\p{M}]/gu, '');

export function splitName(full: string | undefined): { fn?: string; ln?: string } {
  const parts = (full || '').normalize('NFKC').trim().split(/\s+/).filter(Boolean);
  const named = parts.filter((p, i) => !(i < parts.length - 1 && NAME_PREFIXES.has(p.toLowerCase().replace(/\.$/, '').replace(/\.$/, ''))));
  const fn = named[0] ? letters(named[0]) : '';
  const ln = named.length > 1 ? letters(named[named.length - 1]) : '';
  return { ...(fn ? { fn } : {}), ...(ln ? { ln } : {}) };
}

/** Meta-format plain values (before hashing). Never invents missing fields. */
export function normalizeCustomer(c: CheckoutCustomer): Record<string, string> {
  const out: Record<string, string> = {};
  const ph = c.phone ? phoneE164(c.phone) : null; if (ph) out.ph = ph;
  const em = c.email?.trim().toLowerCase(); if (em && /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(em)) out.em = em;
  Object.assign(out, splitName(c.name));
  const district = districtFromAddress(c.address) || (c.shippingZone === 'inside_dhaka' ? 'dhaka' : undefined);
  if (district) { out.ct = district; out.st = DIVISION_OF[district]; }
  const zp = c.address?.replace(/[০-৯]/g, d => String('০১২৩৪৫৬৭৮৯'.indexOf(d))).match(/(?:^|\D)(\d{4})(?:\D|$)/)?.[1];
  if (zp && Number(zp) >= 1000 && Number(zp) <= 9499) out.zp = zp;
  out.country = 'bd';
  return out;
}

