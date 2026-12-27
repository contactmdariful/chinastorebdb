import { describe, expect, it } from 'vitest';
import { audienceAllowed, frequencyAllowed, imageShapeOk, pageAllowed, pickPopup, type StorefrontPopup, type VisitorContext } from './popupRules';

const BLOCKED = ['/admin', '/cart', '/checkout', '/order-success', '/payment-', '/account'];
const popup = (over: Partial<StorefrontPopup> = {}): StorefrontPopup => ({
  id: 'p1', name: 'Eid', image_desktop: 'd.webp', image_mobile: 'm.webp', alt: 'Eid', link: '/shop', blocked: BLOCKED,
  pages_mode: 'all', paths: [], audience: 'all', exclude_buyers: false, trigger: 'delay', trigger_value: 8, frequency_days: 7, ...over,
});
const visitor = (over: Partial<VisitorContext> = {}): VisitorContext => ({
  pathname: '/', isNewVisitor: true, hasOrdered: false, closedAt: {}, shownThisVisit: false, now: 10 * 86_400_000, ...over,
});

describe('pageAllowed', () => {
  it('never shows on checkout, orders, account or admin pages', () => {
    for (const path of ['/cart', '/checkout', '/order-success', '/payment-success', '/account/orders', '/admin/offers']) {
      expect(pageAllowed(popup({ pages_mode: 'specific', paths: [path] }), path)).toBe(false);
    }
  });
  it('all pages leaves out landing pages; home is only the home page', () => {
    expect(pageAllowed(popup(), '/product/rack')).toBe(true);
    expect(pageAllowed(popup(), '/lp/rack-offer')).toBe(false);
    expect(pageAllowed(popup({ pages_mode: 'home' }), '/')).toBe(true);
    expect(pageAllowed(popup({ pages_mode: 'home' }), '/shop')).toBe(false);
  });
  it('specific pages match exactly or by a trailing star, and may include a landing page', () => {
    const p = popup({ pages_mode: 'specific', paths: ['/product/rack', '/category/*', '/lp/eid'] });
    expect(pageAllowed(p, '/product/rack/')).toBe(true);
    expect(pageAllowed(p, '/product/other')).toBe(false);
    expect(pageAllowed(p, '/category/belts')).toBe(true);
    expect(pageAllowed(p, '/categoryx')).toBe(false);
    expect(pageAllowed(p, '/lp/eid')).toBe(true);
    expect(pageAllowed(p, '/shop?x=1')).toBe(false);
  });
});

describe('audience and frequency', () => {
  it('new, returning and everyone; past buyers can be left out', () => {
    expect(audienceAllowed(popup({ audience: 'new' }), visitor())).toBe(true);
    expect(audienceAllowed(popup({ audience: 'new' }), visitor({ isNewVisitor: false }))).toBe(false);
    expect(audienceAllowed(popup({ audience: 'returning' }), visitor({ isNewVisitor: false }))).toBe(true);
    expect(audienceAllowed(popup({ exclude_buyers: true }), visitor({ hasOrdered: true }))).toBe(false);
    expect(audienceAllowed(popup({ exclude_buyers: false }), visitor({ hasOrdered: true }))).toBe(true);
  });
  it('stays away for the chosen days after a close', () => {
    const day = 86_400_000;
    expect(frequencyAllowed(popup(), visitor())).toBe(true);
    expect(frequencyAllowed(popup(), visitor({ closedAt: { p1: 10 * day - 3 * day } }))).toBe(false);
    expect(frequencyAllowed(popup(), visitor({ closedAt: { p1: 10 * day - 8 * day } }))).toBe(true);
    expect(frequencyAllowed(popup({ frequency_days: 0 }), visitor({ closedAt: { p1: 10 * day - 20 * day } }))).toBe(false);
  });
});

describe('pickPopup', () => {
  it('takes the first one that fits and never a second in the same visit', () => {
    const a = popup({ id: 'a', audience: 'returning' });
    const b = popup({ id: 'b' });
    expect(pickPopup([a, b], visitor())?.id).toBe('b');
    expect(pickPopup([a, b], visitor({ isNewVisitor: false }))?.id).toBe('a');
    expect(pickPopup([a, b], visitor({ shownThisVisit: true }))).toBeNull();
    expect(pickPopup([], visitor())).toBeNull();
  });
});

describe('imageShapeOk', () => {
  it('accepts 800x800 and 600x800 for desktop, only 600x800 for mobile', () => {
    expect(imageShapeOk(800, 800, 'desktop')).toBe(true);
    expect(imageShapeOk(600, 800, 'desktop')).toBe(true);
    expect(imageShapeOk(1200, 1600, 'mobile')).toBe(true);
    expect(imageShapeOk(800, 800, 'mobile')).toBe(false);
    expect(imageShapeOk(1600, 600, 'desktop')).toBe(false);
    expect(imageShapeOk(0, 0, 'desktop')).toBe(false);
  });
});
