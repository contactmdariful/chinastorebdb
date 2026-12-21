import { afterEach, describe, expect, it } from 'vitest';
import { captureCouponFromUrl, clearCoupon, getCoupon } from './coupon';

afterEach(() => clearCoupon());
describe('coupon from the link', () => {
  it('keeps a cleaned, upper-case code for this visit', () => {
    captureCouponFromUrl('https://chinastorebdb.com/product/x?coupon=eid-10<script>');
    expect(getCoupon()).toBe('EID-10SCRIPT');
    clearCoupon();
    expect(getCoupon()).toBeNull();
  });
  it('ignores links without one', () => {
    captureCouponFromUrl('https://chinastorebdb.com/product/x?fbclid=abc');
    expect(getCoupon()).toBeNull();
  });
});
