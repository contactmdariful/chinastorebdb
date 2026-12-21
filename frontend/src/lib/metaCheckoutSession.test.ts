import { describe, it, expect, beforeEach } from 'vitest';
import { claimCheckoutEvent, checkoutSignature, endCheckoutSession } from './metaCheckoutSession';
describe('checkout event counting', () => {
  beforeEach(() => endCheckoutSession());
  it('InitiateCheckout once per checkout session, even after reopening', () => {
    const sig = checkoutSignature([{ productId: 'a' }]);
    expect(claimCheckoutEvent(sig, 'ic')).toMatch(/^init_/);
    expect(claimCheckoutEvent(sig, 'ic')).toBeNull();
  });
  it('CheckoutFormComplete once; a saved order starts a new session', () => {
    const sig = checkoutSignature([{ productId: 'a' }]);
    expect(claimCheckoutEvent(sig, 'cfc')).toMatch(/^complete_/);
    expect(claimCheckoutEvent(sig, 'cfc')).toBeNull();
    endCheckoutSession();
    expect(claimCheckoutEvent(sig, 'cfc')).toMatch(/^complete_/);
  });
});
