import { describe, it, expect, vi } from 'vitest';
import { goOrder } from './goOrder';
import { metaCommand } from '@/lib/metaPixel';

describe('landing order button tracking', () => {
  it('tells the order form that an order button was pressed', () => {
    const seen = vi.fn();
    window.addEventListener('zb:lp-order', seen);
    goOrder();
    expect(seen).toHaveBeenCalledTimes(1);
    window.removeEventListener('zb:lp-order', seen);
  });
  it('LandingPageView goes to Meta as a custom event, ViewContent as a standard one', () => {
    expect(metaCommand('LandingPageView')).toBe('trackCustom');
    expect(metaCommand('ViewContent')).toBe('track');
  });
});
