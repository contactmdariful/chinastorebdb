import { describe, it, expect } from 'vitest';
import { cancelReasonRows } from './cancelReasons';
import { CANCEL_REASONS } from '@/components/admin/orders/CancelReasonDialog';
import { matchesActiveOrderFilters, type OrderSummaryRow } from './orderSummary';

describe('cancel reasons report', () => {
  it('counts per reason, biggest first, with share, value, ad orders and notes', () => {
    const r = cancelReasonRows([
      { cancel_reason: 'price', total: 2999, src_channel: 'facebook_ad', cancel_note: 'Daraz is cheaper' },
      { cancel_reason: 'price', total: '2999', src_channel: 'direct' },
      { cancel_reason: 'trust', total: 3500, src_channel: 'facebook_ad' },
      { cancel_reason: null, total: 1000 },
    ]);
    expect(r.total).toBe(4);
    expect(r.lost).toBe(10498);
    expect(r.rows.map((x) => [x.reason, x.orders, x.share])).toEqual([['price', 2, 50], ['none', 1, 25], ['trust', 1, 25]]);
    expect(r.rows[0]).toMatchObject({ value: 5998, fromAds: 1, notes: ['Daraz is cheaper'] });
  });
  it('is empty and safe with no orders', () => {
    expect(cancelReasonRows([])).toEqual({ rows: [], total: 0, lost: 0 });
  });
  it('the reason list has the four reasons from the ads plan and every label is English', () => {
    const values = CANCEL_REASONS.map((x) => x.value);
    for (const v of ['price', 'mistake', 'trust', 'cheaper_elsewhere']) expect(values).toContain(v);
    for (const x of CANCEL_REASONS) expect(x.label).toMatch(/^[\x20-\x7e/]+$/);
  });
});

describe('orders list: source filter and campaign search', () => {
  const base = { id: '1', order_number: 'ZB100', customer_name: 'Rahim', customer_phone: '01700000000', status: 'pending', created_at: '2026-12-27T05:00:00Z' } as OrderSummaryRow;
  const f = { search: '', status: 'all', advancePayment: 'all', stage: 'all' };
  it('filters by source; orders without a source count as direct', () => {
    const ad = { ...base, src_channel: 'facebook_ad' };
    expect(matchesActiveOrderFilters(ad, { ...f, source: 'facebook_ad' })).toBe(true);
    expect(matchesActiveOrderFilters(ad, { ...f, source: 'google_ad' })).toBe(false);
    expect(matchesActiveOrderFilters(base, { ...f, source: 'direct' })).toBe(true);
    expect(matchesActiveOrderFilters(base, { ...f, source: 'facebook_ad' })).toBe(false);
    expect(matchesActiveOrderFilters(base, { ...f, source: 'all' })).toBe(true);
  });
  it('the search box also finds campaign, ad set and ad names', () => {
    const o = { ...base, utm_campaign: 'ZB | Shoe Rack Dec', utm_term: 'BD 25+', utm_content: 'Winning Post' };
    expect(matchesActiveOrderFilters(o, { ...f, search: 'shoe rack' })).toBe(true);
    expect(matchesActiveOrderFilters(o, { ...f, search: 'winning' })).toBe(true);
    expect(matchesActiveOrderFilters(o, { ...f, search: 'nothing' })).toBe(false);
  });
});
