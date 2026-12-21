import { describe, it, expect } from 'vitest';
import { isPurchaseEligible } from './purchaseEligibility';
describe('purchase eligibility', () => {
  it('cancelled orders are never purchases', () => expect(isPurchaseEligible('cancelled')).toBe(false));
  it('pending and incomplete orders are not purchases', () => {
    expect(isPurchaseEligible('pending')).toBe(false);
    expect(isPurchaseEligible('abandoned')).toBe(false);
  });
  it('returned or trashed orders are not purchases', () => {
    expect(isPurchaseEligible('returned')).toBe(false);
    expect(isPurchaseEligible('confirmed', true)).toBe(false);
  });
  it('confirmed orders are purchases', () => expect(isPurchaseEligible('confirmed')).toBe(true));
});
