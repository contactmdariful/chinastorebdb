import { describe, it, expect, vi, afterEach } from 'vitest';
import { checkoutRequestEvent, guardPendingCheckout } from './checkoutTelemetry';
afterEach(() => { delete window.__lovableEvents; });
describe('checkout leave guard', () => {
  it('warns only while a request is pending and records no customer data', () => {
    const track = vi.fn(); window.__lovableEvents = { track };
    const release = guardPendingCheckout(performance.now());
    const unload = new Event('beforeunload', { cancelable: true });
    window.dispatchEvent(unload);
    expect(unload.defaultPrevented).toBe(true);
    window.dispatchEvent(new Event('pagehide'));
    expect(track).toHaveBeenCalledWith('project.checkout_request', { phase: 'left_during_submit', elapsed_ms: expect.any(Number) });
    release();
    const next = new Event('beforeunload', { cancelable: true }); window.dispatchEvent(next);
    expect(next.defaultPrevented).toBe(false);
  });
  it('cannot break checkout when diagnostics throw', () => {
    window.__lovableEvents = { track: () => { throw new Error('offline'); } };
    expect(() => checkoutRequestEvent('request_started')).not.toThrow();
  });
});