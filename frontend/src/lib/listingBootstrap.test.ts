import { beforeEach, describe, expect, it } from 'vitest';
import { QueryClient } from '@tanstack/react-query';
import { seedListingQueries } from './homepageBootstrap';

describe('public listing bootstrap', () => {
  beforeEach(() => { document.head.innerHTML = ''; history.replaceState({}, '', '/category/home'); });
  const install = (path: string, ts = Date.now()) => {
    const el = document.createElement('script');
    el.type = 'application/json';
    el.id = '__LISTING_BOOTSTRAP__';
    el.textContent = JSON.stringify({ path, ts, queries: [
      { key: ['products-paged', { categoryGroups: [['home']] }, 0], data: { products: [{ id: 'p1', price: 3499 }], total: 79 } },
      { key: ['admin-orders'], data: [{ id: 'private' }] },
    ] });
    document.head.appendChild(el);
  };
  it('seeds only public page data on the matching path', () => {
    const qc = new QueryClient(); install('/category/home'); seedListingQueries(qc);
    expect(qc.getQueryData(['products-paged', { categoryGroups: [['home']] }, 0])).toEqual({ products: [{ id: 'p1', price: 3499 }], total: 79 });
    expect(qc.getQueryData(['admin-orders'])).toBeUndefined();
  });
  it('does not restore another collection or an expired snapshot', () => {
    const qc = new QueryClient(); install('/category/kitchen'); seedListingQueries(qc);
    expect(qc.getQueryCache().getAll()).toHaveLength(0);
    document.head.innerHTML = ''; install('/category/home', Date.now() - 31 * 60_000); seedListingQueries(qc);
    expect(qc.getQueryCache().getAll()).toHaveLength(0);
  });
});