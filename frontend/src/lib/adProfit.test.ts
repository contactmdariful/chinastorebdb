import { describe, expect, it } from 'vitest';
import { groupAds } from './adProfit';
import type { AdProfitRow } from '@/hooks/useFinance';

const row = (o: Partial<AdProfitRow>): AdProfitRow => ({ ad_id: 'a', ad_name: 'A', adset_name: '', campaign_id: 'c1', campaign_name: 'C1', spend: 0, clicks: 0, placed: 0, delivered: 0, returned: 0, revenue: 0, order_profit: 0, return_loss: 0, net_after_ads: 0, ...o });

describe('groupAds', () => {
  const rows = [
    row({ ad_id: 'a1', ad_name: 'Video', spend: 100, delivered: 2, revenue: 600, order_profit: 300, return_loss: -50, net_after_ads: 150 }),
    row({ ad_id: 'a2', ad_name: 'Photo', spend: 200, delivered: 1, revenue: 300, order_profit: 100, net_after_ads: -100 }),
    row({ ad_id: '', ad_name: '', campaign_id: '', campaign_name: '', delivered: 3, revenue: 900, order_profit: 400, net_after_ads: 400 }),
  ];
  it('sums a campaign and computes ROAS and cost per delivered order', () => {
    const [c, none] = groupAds(rows, 'campaign');
    expect(c).toMatchObject({ spend: 300, delivered: 3, revenue: 900, roas: 3, cost_per_delivered: 100, net_after_ads: 50, ads: 2 });
    expect(none.organic).toBe(true);
  });
  it('keeps orders with no ad on their own last line, best ad first', () => {
    const g = groupAds(rows, 'ad');
    expect(g.map((x) => x.name)).toEqual(['Video', 'Photo', expect.stringContaining('no ad')]);
    expect(g[2].roas).toBeNull();
  });
});
