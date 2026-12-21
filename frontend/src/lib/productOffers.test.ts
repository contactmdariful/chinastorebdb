import { describe, expect, it } from 'vitest';
import { isOfferLive, productOffers } from './productOffers';

describe('productOffers', () => {
  it('works out the discount and savings', () => {
    expect(productOffers(2999, 4000, true)).toEqual({ discountPercent: 25, savings: 1001, freeShipping: true, limitedOffer: false });
  });
  it('free shipping only when the product says so', () => {
    expect(productOffers(2999, 4000, false).freeShipping).toBe(false);
    expect(productOffers(2999, 4000, true).freeShipping).toBe(true);
  });
  it('no discount, no offer', () => {
    expect(productOffers(4000, 4000, false)).toEqual({ discountPercent: 0, savings: 0, freeShipping: false, limitedOffer: false });
    expect(productOffers(4000, null, false).limitedOffer).toBe(false);
  });
  it('"limited offer" only with a future end time', () => {
    const future = new Date(Date.now() + 86400_000).toISOString();
    const past = new Date(Date.now() - 1000).toISOString();
    expect(productOffers(2999, 4999, true, future).limitedOffer).toBe(true);
    expect(productOffers(2999, 4999, true, past).limitedOffer).toBe(false);
    expect(productOffers(4999, 4999, true, future).limitedOffer).toBe(false);
    expect(isOfferLive('nonsense')).toBe(false);
  });
});
