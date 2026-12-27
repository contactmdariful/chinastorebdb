import { describe, it, expect, vi } from 'vitest';
import { goOrder } from './goOrder';
import { metaCommand } from '@/lib/metaPixel';

describe('landing order button tracking', () => {
  it('only scrolls to the order form: AddToCart and InitiateCheckout wait for the first touch of the form', () => {
    const seen = vi.fn();
    const scroll = vi.fn();
    const form = document.createElement('div');
    form.id = 'order';
    form.scrollIntoView = scroll;
    document.body.appendChild(form);
    window.addEventListener('zb:lp-order', seen);
    goOrder();
    expect(seen).not.toHaveBeenCalled();
    expect(scroll).toHaveBeenCalledTimes(1);
    window.removeEventListener('zb:lp-order', seen);
    form.remove();
  });
  it('LandingPageView goes to Meta as a custom event, ViewContent as a standard one', () => {
    expect(metaCommand('LandingPageView')).toBe('trackCustom');
    expect(metaCommand('ViewContent')).toBe('track');
  });
});
