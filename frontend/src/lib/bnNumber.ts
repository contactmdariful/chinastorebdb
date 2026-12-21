/**
 * Bangla digits for prices on the storefront: one function, so every place shows the same "৳২,৯৯৯".
 * Grouping follows Bangladesh (১,৫০,০০০). Whole taka only (prices and savings are whole numbers).
 */
const BN = ['০', '১', '২', '৩', '৪', '৫', '৬', '৭', '৮', '৯'];

export function bnDigits(value: string | number): string {
  return String(value).replace(/[0-9]/g, (d) => BN[Number(d)]);
}

/** 2999 → "২,৯৯৯"; 150000 → "১,৫০,০০০". */
export function bnNumber(n: number): string {
  const whole = Math.round(Number.isFinite(n) ? n : 0);
  const sign = whole < 0 ? '-' : '';
  const s = String(Math.abs(whole));
  const last3 = s.slice(-3);
  const rest = s.slice(0, -3).replace(/\B(?=(\d{2})+(?!\d))/g, ',');
  return sign + bnDigits(rest ? `${rest},${last3}` : last3);
}

/**
 * Price for the storefront: "৳2,999" — English digits (owner's choice, Dec 2026: clearer than Bangla
 * digits). Kept under the old name so every price place stays on one function.
 */
export function bnTaka(n: number): string {
  const whole = Math.round(Number.isFinite(n) ? n : 0);
  return `৳${whole.toLocaleString('en-US')}`;
}

/** Bangla digits → English (০১৭… → 017…), for phone input. */
export function toEnglishDigits(value: string): string {
  return value.replace(/[০-৯]/g, (d) => String(BN.indexOf(d)));
}

/** Price with English digits, e.g. ৳4,500 (used by the landing page price tiles). */
export function enTaka(n: number): string {
  return '৳' + Math.round(Number(n) || 0).toLocaleString('en-US');
}
