import { afterEach, describe, expect, it } from 'vitest';
import { currentLandingSlug, setHomeLandingSlug } from './landingSlug';

afterEach(() => setHomeLandingSlug(null));

describe('the landing page an order came from', () => {
  it('reads /lp/<slug>', () => {
    expect(currentLandingSlug('/lp/honey-offer')).toBe('honey-offer');
    expect(currentLandingSlug('/lp/honey-offer/')).toBe('honey-offer');
  });
  it('on "/" is the page shown there, and nothing elsewhere', () => {
    expect(currentLandingSlug('/')).toBeNull();
    setHomeLandingSlug('honey-offer');
    expect(currentLandingSlug('/')).toBe('honey-offer');
    expect(currentLandingSlug('/track-order')).toBeNull();
  });
});
