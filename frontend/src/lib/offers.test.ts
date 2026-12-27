import { describe, expect, it } from 'vitest';
import { bumpText, describeOffer, nextStepText, progressPercent } from './offers';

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

describe('order bump text', () => {
  const taka = (n: number) => `৳${n}`;
  it('uses the admin headline, else a default line with the price', () => {
    expect(bumpText({ headline: 'কভার যোগ করুন', price: 99 }, taka)).toBe('কভার যোগ করুন');
    expect(bumpText({ headline: '  ', price: 99 }, taka)).toBe('৳99-এ এটাও যোগ করুন');
  });
  it('describes an add-on for the admin list', () => {
    expect(describeOffer({ type: 'order_bump', config: { product_id: 'x', price: 99, min: 2000 } }, 'Cover')).toBe('Add-on "Cover" for ৳99, when the cart is ৳2000+');
    expect(describeOffer({ type: 'order_bump', config: { product_id: 'x', price: 99 } })).toBe('Add-on for ৳99');
  });
});

describe('product rule descriptions', () => {
  const names = (id?: string) => ({ a: 'Rack', b: 'Cover' } as Record<string, string>)[id ?? ''];
  it('describes buy X get Y and bundles', () => {
    expect(describeOffer({ type: 'buy_x_get_y', config: { buy_product_id: 'a', buy_qty: 2, get_product_id: 'a', get_qty: 1, percent: 100 } }, names)).toBe('Buy 2 Rack, get 1 Rack free');
    expect(describeOffer({ type: 'buy_x_get_y', config: { buy_product_id: 'a', buy_qty: 1, get_product_id: 'b', get_qty: 1, percent: 50 } }, names)).toBe('Buy 1 Rack, get 1 Cover 50% off');
    expect(describeOffer({ type: 'bundle', config: { items: [{ product_id: 'a', qty: 1 }, { product_id: 'b', qty: 2 }], price: 999 } }, names)).toBe('1× Rack + 2× Cover for ৳999');
  });
});
