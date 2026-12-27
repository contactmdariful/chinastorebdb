import { describe, expect, it } from 'vitest';
import { describeOffer, nextStepText, progressPercent } from './offers';

const taka = (n: number) => `৳${n}`;

describe('offers helpers', () => {
  it('words the next step, rounding up the remaining amount', () => {
    expect(nextStepText({ kind: 'free_shipping', remaining: 299.4, reward: 'ফ্রি ডেলিভারি' }, taka)).toBe('আর ৳300 কিনলে ফ্রি ডেলিভারি');
    expect(nextStepText(null, taka)).toBeNull();
    expect(nextStepText({ kind: 'discount', remaining: 0, reward: '5% ছাড়' }, taka)).toBeNull();
  });
  it('measures the way to the next step', () => {
    expect(progressPercent(750, { kind: 'free_shipping', remaining: 250, reward: 'x' })).toBe(75);
    expect(progressPercent(0, { kind: 'free_shipping', remaining: 1000, reward: 'x' })).toBe(0);
    expect(progressPercent(500, null)).toBe(100);
  });
  it('describes a rule in one line', () => {
    expect(describeOffer({ type: 'free_shipping', config: { min: 1500, zone: 'outside_dhaka' } })).toBe('Free delivery from ৳1500 (outside Dhaka)');
    expect(describeOffer({ type: 'cart_discount', config: { tiers: [{ min: 2000, kind: 'percent', value: 5 }, { min: 3500, kind: 'amount', value: 200 }] } }))
      .toBe('৳2000+ → 5% off · ৳3500+ → ৳200 off');
  });
});
