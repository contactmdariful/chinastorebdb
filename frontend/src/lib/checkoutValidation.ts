import * as z from 'zod';

/**
 * Shared checkout rules for the product-page checkout popup and the /checkout page.
 * Customers often type with a Bangla keyboard, so phone numbers may arrive as
 * Bangla digits (০১৭…) or with spaces/dashes; those are real numbers, not errors.
 */
const BN_DIGITS = '০১২৩৪৫৬৭৮৯';
export const BD_PHONE_REGEX = /^(?:\+?880|0)?1[3-9]\d{8}$/;

export const normalizeCheckoutPhone = (raw: string | null | undefined): string => {
  const ascii = String(raw ?? '').replace(/[০-৯]/g, (d) => String(BN_DIGITS.indexOf(d))).trim();
  const digits = ascii.replace(/\D/g, '');
  // +880 / 880 / 88 before the local number: keep the 11-digit 01XXXXXXXXX form.
  if (/^8801[3-9]\d{8}$/.test(digits)) return digits.slice(2);
  return ascii.startsWith('+') ? `+${digits}` : digits;
};

export const isValidCheckoutPhone = (raw: string | null | undefined): boolean =>
  BD_PHONE_REGEX.test(normalizeCheckoutPhone(raw));

export const CHECKOUT_MIN_ADDRESS = 10;

export const checkoutSchema = z.object({
  name: z.string().trim().min(2, 'আপনার নাম লিখুন'),
  phone: z.string().refine(isValidCheckoutPhone, 'সঠিক মোবাইল নম্বর দিন (১১ ডিজিট, যেমন ০১৭XXXXXXXX)'),
  address: z
    .string()
    .trim()
    .min(CHECKOUT_MIN_ADDRESS, 'পূর্ণ ঠিকানা লিখুন — এলাকা, থানা ও জেলা'),
  notes: z.string().optional(),
});

export type CheckoutFormData = z.infer<typeof checkoutSchema>;

/**
 * The delivery area is never left empty: an empty area silently blocked
 * orders (customers on free-delivery products skipped it and left). The
 * higher-charge area is the default so an unchanged choice never undercharges.
 */
export const DEFAULT_SHIPPING_ZONE = 'outside_dhaka' as const;
export const resolveShippingZone = <T extends string>(selected: T | null | undefined): T | typeof DEFAULT_SHIPPING_ZONE =>
  selected || DEFAULT_SHIPPING_ZONE;

export type CheckoutField = 'name' | 'phone' | 'address' | 'shipping_zone';
const FIELD_ORDER: CheckoutField[] = ['name', 'phone', 'address', 'shipping_zone'];
const FIELD_LABELS: Record<CheckoutField, string> = {
  name: 'নাম',
  phone: 'মোবাইল নম্বর',
  address: 'ঠিকানা',
  shipping_zone: 'ডেলিভারি এলাকা',
};

/** Invalid fields in on-screen order, so the first one can be focused. */
export const orderedInvalidFields = (
  formErrorKeys: string[],
  shippingZoneMissing: boolean,
): CheckoutField[] =>
  FIELD_ORDER.filter((field) =>
    field === 'shipping_zone' ? shippingZoneMissing : formErrorKeys.includes(field),
  );

export const describeInvalidFields = (fields: CheckoutField[]): string =>
  `অর্ডার জমা হয়নি — ${fields.map((f) => FIELD_LABELS[f]).join(', ')} ঠিক করে আবার "অর্ডার কনফার্ম করুন" চাপুন`;

export type CheckoutFailureKind = 'network' | 'out_of_stock' | 'invalid' | 'server';

export const classifyCheckoutError = (error: unknown): CheckoutFailureKind => {
  const e = error as { errorCode?: string; message?: string; name?: string } | null;
  const message = String(e?.message || '');
  if (e?.errorCode === 'OUT_OF_STOCK' || /stock|unavailable/i.test(message)) return 'out_of_stock';
  if (/invalid/i.test(message)) return 'invalid';
  if (/taking longer|failed to fetch|network|timeout|load failed|FunctionsFetchError|FunctionsRelayError/i.test(`${message} ${e?.name || ''}`)) {
    return 'network';
  }
  return 'server';
};

export const checkoutErrorMessage = (error: unknown): string => {
  if ((error as { uncertain?: boolean } | null)?.uncertain) {
    return 'অর্ডারটি সেভ হয়েছে কিনা নিশ্চিত হওয়া যায়নি। নতুন অর্ডার না করে আবার "অর্ডার কনফার্ম করুন" চাপুন — একই অর্ডার দুবার হবে না।';
  }
  switch (classifyCheckoutError(error)) {
    case 'out_of_stock':
      return 'পণ্যটি এই মুহূর্তে স্টকে নেই। পরিমাণ কমিয়ে আবার চেষ্টা করুন অথবা আমাদের কল করুন।';
    case 'invalid':
      return 'অর্ডার জমা হয়নি — নাম, মোবাইল নম্বর আর পূর্ণ ঠিকানা দেখে আবার চেষ্টা করুন।';
    case 'network':
      return 'ইন্টারনেট সংযোগে সমস্যা হয়েছে। আপনার লেখা তথ্য রাখা আছে — আবার "অর্ডার কনফার্ম করুন" চাপুন, একই অর্ডার দুবার হবে না।';
    default:
      return 'অর্ডারটি নিশ্চিত করা যায়নি। আবার চেষ্টা করুন অথবা আমাদের কল করুন।';
  }
};
