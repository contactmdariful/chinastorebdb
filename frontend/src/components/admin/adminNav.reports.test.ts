import { describe, expect, it } from 'vitest';
import { ADMIN_NAV, isGroupActive, isNavItemActive, visibleNav } from './adminNav';
import { REPORT_PAGES } from './reports/reportPages';

describe('Analytics menu holds the report pages', () => {
  const group = ADMIN_NAV.find((g) => g.key === 'analytics')!;
  const items = group.items!;

  it('has one link per report page, in sections, plus Accounting Overview', () => {
    for (const r of REPORT_PAGES) expect(items.some((i) => i.url === `/admin/reports?tab=${r.key}`)).toBe(true);
    expect(items.filter((i) => i.section).map((i) => i.section)).toEqual(['Money', 'Orders & stock', 'Customers', 'Accounting']);
    expect(items.some((i) => i.url === '/admin/accounting')).toBe(true);
  });

  it('marks only the open report as active', () => {
    const on = (search: string) => items.filter((i) => isNavItemActive(i.url, '/admin/reports', search, items)).map((i) => i.title);
    expect(on('?tab=pnl')).toEqual(['Profit & Loss']);
    expect(on('?tab=sources')).toEqual(['Sources & Ads']);
    expect(on('?tab=duplicates')).toEqual(['Duplicates']);
  });

  it('opens Overview when there is no tab or an unknown one, like the page does', () => {
    for (const search of ['', '?tab=nope', '?x=1']) {
      expect(items.filter((i) => isNavItemActive(i.url, '/admin/reports', search, items)).map((i) => i.title)).toEqual(['Overview']);
    }
  });

  it('keeps the group open on report pages and the old /admin/reports link working', () => {
    expect(isGroupActive(group, '/admin/reports', '?tab=close')).toBe(true);
    expect(isGroupActive(group, '/admin/accounting', '')).toBe(true);
  });

  it('is hidden without the accounting permission', () => {
    expect(visibleNav(() => false).some((g) => g.key === 'analytics')).toBe(false);
    expect(visibleNav((p) => p === 'accounting.view').find((g) => g.key === 'analytics')!.items!.length).toBe(items.length);
  });
});
