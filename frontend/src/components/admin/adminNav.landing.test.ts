import { describe, expect, it } from 'vitest';
import { ADMIN_NAV, isGroupActive, isNavItemActive } from './adminNav';

describe('landing pages menu', () => {
  const group = ADMIN_NAV.find((g) => g.key === 'landing')!;
  it('is its own group, not under Products', () => {
    expect(group.items?.map((i) => i.title)).toEqual(['All Pages', 'New Page', 'Templates', 'Performance', 'Settings & AI']);
    expect(ADMIN_NAV.find((g) => g.key === 'products')!.items!.some((i) => /landing/i.test(i.url))).toBe(false);
  });
  it('highlights the right item', () => {
    const it = group.items!;
    expect(isNavItemActive('/admin/landing-pages', '/admin/landing-pages', '', it)).toBe(true);
    expect(isNavItemActive('/admin/landing-pages', '/admin/landing-pages', '?new=1', it)).toBe(false);
    expect(isNavItemActive('/admin/landing-pages?new=1', '/admin/landing-pages', '?new=1', it)).toBe(true);
    expect(isNavItemActive('/admin/landing-pages', '/admin/landing-pages/abc-123', '', it)).toBe(true);
    expect(isNavItemActive('/admin/landing-pages', '/admin/landing-pages/templates', '', it)).toBe(false);
    expect(isNavItemActive('/admin/landing-pages/templates', '/admin/landing-pages/templates', '', it)).toBe(true);
    expect(isNavItemActive('/admin/landing-pages', '/admin/landing-pages/performance', '', it)).toBe(false);
    expect(isNavItemActive('/admin/landing-pages/settings', '/admin/landing-pages/settings', '', it)).toBe(true);
    expect(isGroupActive(group, '/admin/landing-pages/abc', '')).toBe(true);
  });
});
