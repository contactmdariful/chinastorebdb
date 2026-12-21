// Single source for every SMS text: each builder tries richer variants first and
// returns the first that fits ONE segment. Every message ends with "chinastorebdb.com".
export const SMS_SITE = 'chinastorebdb.com';
const GSM_BASIC = "@£$¥èéùìòÇ\nØø\rÅåΔ_ΦΓΛΩΠΨΣΘΞÆæßÉ !\"#¤%&'()*+,-./0123456789:;<=>?¡ABCDEFGHIJKLMNOPQRSTUVWXYZÄÖÑÜ§¿abcdefghijklmnopqrstuvwxyzäöñüà";
const GSM_EXT = "^{}\\[~]|€\f";

export type SmsEncoding = 'GSM-7' | 'UCS-2';
export interface SmsInfo { encoding: SmsEncoding; units: number; segments: number; limit: number }
export interface FittedSms extends SmsInfo { text: string; fits: boolean }

export function smsInfo(text: string): SmsInfo {
  let units = 0;
  for (const ch of text) {
    if (GSM_BASIC.includes(ch)) units += 1;
    else if (GSM_EXT.includes(ch)) units += 2;
    else { const u = text.length; return { encoding: 'UCS-2', units: u, limit: 70, segments: u <= 70 ? 1 : Math.ceil(u / 67) }; }
  }
  return { encoding: 'GSM-7', units, limit: 160, segments: units <= 160 ? 1 : Math.ceil(units / 153) };
}

export const clean = (v: unknown) => String(v ?? '').replace(/\s+/g, ' ').trim();

/** Picks the first variant that fits one segment; otherwise the shortest (never cut mid-value). */
export function fitSms(bodies: Array<string | false | null | undefined>): FittedSms {
  const all = bodies.filter((b): b is string => !!b).map((b) => `${clean(b)} ${SMS_SITE}`);
  for (const text of all) { const i = smsInfo(text); if (i.segments === 1) return { text, ...i, fits: true }; }
  const text = all.reduce((a, b) => (smsInfo(b).units < smsInfo(a).units ? b : a));
  const i = smsInfo(text);
  console.error('_SHARED_SMSTEXT_E01');
  return { text, ...i, fits: false };
}

export type SmsLang = 'en' | 'bn';
export interface StatusSmsData { name?: string; orderNumber: string; trackingCode?: string; trackingLink?: string }
type Builder = (d: { n: string; name: string; code: string; link: string }) => Array<string | false>;

const STATUS: Record<string, Record<SmsLang, Builder>> = {
  pending: {
    bn: ({ n, name }) => [name && `${name}, অর্ডার #${n} পেয়েছি। শীঘ্রই কনফার্ম করা হবে।`, name && `${name}, অর্ডার #${n} পেয়েছি।`, `অর্ডার #${n} পেয়েছি। শীঘ্রই কনফার্ম করা হবে।`, `অর্ডার #${n} পেয়েছি।`],
    en: ({ n, name }) => [name && `Hi ${name}, we received your order #${n}. We'll confirm it shortly. Thank you!`, `We received your order #${n}. We'll confirm it shortly. Thank you!`],
  },
  confirmed: {
    bn: ({ n, name }) => [name && `${name}, অর্ডার #${n} কনফার্ম হয়েছে। পাঠানো হলে জানাবো।`, name && `${name}, অর্ডার #${n} কনফার্ম হয়েছে।`, `অর্ডার #${n} কনফার্ম হয়েছে। পাঠানো হলে জানাবো।`, `অর্ডার #${n} কনফার্ম হয়েছে।`],
    en: ({ n, name }) => [name && `Hi ${name}, your order #${n} is confirmed. We'll notify you when it ships.`, `Your order #${n} is confirmed. We'll notify you when it ships.`],
  },
  shipped: {
    bn: ({ n, name, code, link }) => [name && link && `${name}, অর্ডার #${n} পাঠানো হয়েছে। ট্র্যাক: ${link}`, link && `অর্ডার #${n} পাঠানো হয়েছে। ট্র্যাক: ${link}`, code && `অর্ডার #${n} পাঠানো হয়েছে। ট্র্যাকিং: ${code}`, code && `অর্ডার #${n} পাঠানো হয়েছে। কোড: ${code}`, code && `#${n} পাঠানো হয়েছে। কোড: ${code}`, `অর্ডার #${n} পাঠানো হয়েছে। ট্র্যাক করুন:`],
    en: ({ n, name, code, link }) => [name && link && `Hi ${name}, your order #${n} has shipped. Track: ${link}`, link && `Your order #${n} has shipped. Track: ${link}`, code && `Your order #${n} has shipped. Tracking: ${code}`, `Your order #${n} has shipped. Track at`],
  },
  delivered: {
    bn: ({ n, name }) => [name && `${name}, অর্ডার #${n} ডেলিভারি হয়েছে। ধন্যবাদ!`, `অর্ডার #${n} ডেলিভারি হয়েছে। কেনাকাটার জন্য ধন্যবাদ!`, `অর্ডার #${n} ডেলিভারি হয়েছে।`],
    en: ({ n, name }) => [name && `Hi ${name}, your order #${n} has been delivered. Thank you for shopping with us!`, `Your order #${n} has been delivered. Thank you for shopping with us!`],
  },
  cancelled: {
    bn: ({ n, name }) => [name && `${name}, অর্ডার #${n} বাতিল হয়েছে। প্রয়োজনে যোগাযোগ করুন।`, `অর্ডার #${n} বাতিল হয়েছে। প্রয়োজনে যোগাযোগ করুন।`, `অর্ডার #${n} বাতিল হয়েছে।`],
    en: ({ n, name }) => [name && `Hi ${name}, your order #${n} has been cancelled. Contact us if you need help.`, `Your order #${n} has been cancelled. Contact us if you need help.`],
  },
  returned: {
    bn: ({ n, name }) => [name && `${name}, অর্ডার #${n} ফেরত এসেছে। প্রয়োজনে যোগাযোগ করুন।`, `অর্ডার #${n} ফেরত এসেছে। প্রয়োজনে যোগাযোগ করুন।`, `অর্ডার #${n} ফেরত এসেছে।`],
    en: ({ n, name }) => [name && `Hi ${name}, your order #${n} has been returned. Contact us if you need help.`, `Your order #${n} has been returned. Contact us if you need help.`],
  },
};

export const hasStatusSms = (status: string) => status in STATUS;
export function statusSms(status: string, lang: SmsLang, d: StatusSmsData): FittedSms {
  const b = STATUS[status][lang === 'bn' ? 'bn' : 'en'];
  return fitSms(b({ n: clean(d.orderNumber), name: clean(d.name), code: clean(d.trackingCode), link: clean(d.trackingLink) }));
}

export function adminOrderSms(o: { orderNumber: string; name?: string; total: number | string; address?: string; incomplete?: boolean }) {
  const h = o.incomplete ? 'Incomplete 5 min!' : 'New order!';
  const n = clean(o.orderNumber), name = clean(o.name), addr = clean(o.address), t = `BDT ${clean(o.total)}`;
  return fitSms([name && addr && `${h} #${n} - ${name} - ${t} - ${addr}`, name && `${h} #${n} - ${name} - ${t}`, `${h} #${n} - ${t}`]);
}

export function riskOrderSms(o: { orderNumber: string; name?: string; phone?: string; rating: number; ok: number; total: number }) {
  const n = clean(o.orderNumber), name = clean(o.name), ph = clean(o.phone), r = `রেটিং ${Math.round(o.rating)}% (${o.ok}/${o.total})`;
  return fitSms([name && ph && `ঝুঁকিপূর্ণ অর্ডার #${n} ${name} ${ph} ${r}`, ph && `ঝুঁকিপূর্ণ অর্ডার #${n} ${ph} ${r}`, `ঝুঁকিপূর্ণ অর্ডার #${n} ${r}`]);
}

export const otpSms = (otp: string) => fitSms([`Your verification code is ${clean(otp)}. Valid for 5 minutes. Do not share this code.`]);

export function cooldownResetSms(name?: string) {
  const c = clean(name);
  return fitSms([c && `${c}, আপনার অর্ডার লিমিট রিসেট হয়েছে। আবার অর্ডার করুন:`, `আপনার অর্ডার লিমিট রিসেট হয়েছে। আবার অর্ডার করুন:`]);
}

export function paymentFailedSms(o: { orderNumber: string; amount: number | string; name?: string }) {
  const n = clean(o.orderNumber), a = clean(o.amount), c = clean(o.name);
  return fitSms([c && `${c}, অর্ডার #${n} এর ৳${a} পেমেন্ট ব্যর্থ। আবার চেষ্টা করুন:`, `অর্ডার #${n} এর ৳${a} পেমেন্ট ব্যর্থ। আবার চেষ্টা করুন:`, `অর্ডার #${n} এর ৳${a} পেমেন্ট ব্যর্থ।`]);
}

export function advancePaymentSms(o: { orderNumber: string; amount: number | string; name?: string }) {
  const n = clean(o.orderNumber), a = clean(o.amount), c = clean(o.name);
  return fitSms([c && `Hi ${c}, we received your advance payment of Tk ${a} for order #${n}. Your order is confirmed. Thank you!`, `We received your advance payment of Tk ${a} for order #${n}. Your order is confirmed. Thank you!`]);
}

export function lowStockSms(critical: boolean, items: Array<{ name: string; stock: number }>) {
  const head = `${critical ? 'CRITICAL' : 'LOW'} stock: ${items.length} item(s).`;
  const variants: string[] = [];
  for (let k = Math.min(items.length, 5); k >= 1; k--) {
    const list = items.slice(0, k).map((i) => `${clean(i.name)}: ${i.stock}`).join('; ');
    variants.push(`${head} ${list}${items.length > k ? ` +${items.length - k} more` : ''}.`);
  }
  variants.push(`${head} Check admin panel.`);
  return fitSms(variants);
}

export const testSms = (lang: SmsLang) => fitSms([lang === 'bn' ? 'এটি টেস্ট SMS। আপনার SMS সেটিংস ঠিক আছে।' : 'This is a test SMS. Your SMS settings are working correctly!']);
