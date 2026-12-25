import { describe, expect, it } from 'vitest';
import { byAd, byChannel, perDelivered, roas } from './sourceReport';

const o = (status: string, extra: Record<string, unknown> = {}) => ({ status, total: 1000, ...extra });

describe('source report', () => {
  it('counts channels, skipping abandoned carts', () => {
    const r = byChannel([o('delivered', { src_channel: 'facebook_ad' }), o('pending', { src_channel: 'facebook_ad' }), o('abandoned', { src_channel: 'facebook_ad' }), o('confirmed', { src_channel: 'whatsapp' }), o('pending')]);
    expect(r.find((x) => x.channel === 'facebook_ad')).toMatchObject({ orders: 2, delivered: 1, deliveredRevenue: 1000 });
    expect(r.find((x) => x.channel === 'unknown')?.orders).toBe(1);
  });
  it('joins spend by ad id and works out cost per delivered order and real ROAS', () => {
    const ad = { src_channel: 'facebook_ad', ad_id: '11', utm_content: 'Video A', utm_campaign: 'Rack' };
    const rows = byAd([o('delivered', ad), o('delivered', ad), o('returned', ad), o('cancelled', ad)], [{ ad_id: '11', spend: 1500, ad_name: 'Video A' }, { ad_id: '22', spend: 400, ad_name: 'Photo B' }]);
    const a = rows.find((r) => r.ad_id === '11')!;
    expect(a).toMatchObject({ orders: 4, confirmed: 3, delivered: 2, returned: 1, cancelled: 1, spend: 1500 });
    expect(perDelivered(a)).toBe(750);
    expect(roas(a)).toBeCloseTo(2000 / 1500);
    expect(rows.find((r) => r.ad_id === '22')).toMatchObject({ orders: 0, spend: 400 });
  });
});
