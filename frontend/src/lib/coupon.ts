/**
 * Coupon from an ad or message link (chinastorebdb.com/product/x?coupon=EID10). Kept for this visit (also when the
 * browser blocks storage); the checkout shows what it takes off and the server checks it again at order time.
 */
const KEY = 'zb_coupon_v1';
let memory: string | null = null;

const clean = (v: string | null | undefined) => (v || '').replace(/[^A-Za-z0-9_-]/g, '').toUpperCase().slice(0, 40);

export function captureCouponFromUrl(href = typeof window !== 'undefined' ? window.location.href : '') {
  try {
    const code = clean(new URL(href).searchParams.get('coupon'));
    if (!code) return;
    memory = code;
    try { sessionStorage.setItem(KEY, code); } catch { /* memory only */ }
  } catch { /* bad URL */ }
}

export function getCoupon(): string | null {
  if (memory) return memory;
  try { memory = clean(sessionStorage.getItem(KEY)) || null; } catch { /* none */ }
  return memory;
}

export function clearCoupon() {
  memory = null;
  try { sessionStorage.removeItem(KEY); } catch { /* none */ }
}
