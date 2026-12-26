import type { AdProfitRow } from '@/hooks/useFinance';

export interface AdGroup {
  key: string; name: string; sub?: string; ads: number; spend: number; placed: number; delivered: number; returned: number;
  revenue: number; profit_before_ads: number; net_after_ads: number; roas: number | null; cost_per_delivered: number | null; organic: boolean;
}

const NO_AD = 'Orders with no ad on the link (direct, organic, old links)';

export function toGroup(key: string, name: string, rows: AdProfitRow[], sub?: string): AdGroup {
  const sum = (f: (r: AdProfitRow) => number) => rows.reduce((t, r) => t + f(r), 0);
  const spend = sum((r) => r.spend);
  const delivered = sum((r) => r.delivered);
  const revenue = sum((r) => r.revenue);
  return {
    key, name, sub, ads: rows.length, spend, placed: sum((r) => r.placed), delivered, returned: sum((r) => r.returned), revenue,
    profit_before_ads: sum((r) => r.order_profit + r.return_loss), net_after_ads: sum((r) => r.net_after_ads),
    roas: spend > 0 ? Math.round((revenue / spend) * 100) / 100 : null,
    cost_per_delivered: spend > 0 && delivered > 0 ? Math.round(spend / delivered) : null,
    organic: key === '',
  };
}

/** One line per ad, or per campaign. Orders with no ad id are always their own line, never mixed into a campaign. */
export function groupAds(rows: AdProfitRow[], by: 'ad' | 'campaign'): AdGroup[] {
  const organic = rows.filter((r) => !r.ad_id);
  const ads = rows.filter((r) => r.ad_id);
  let out: AdGroup[];
  if (by === 'ad') {
    out = ads.map((r) => toGroup(r.ad_id, r.ad_name || `Ad ${r.ad_id}`, [r], r.campaign_name || undefined));
  } else {
    const m = new Map<string, AdProfitRow[]>();
    for (const r of ads) { const k = r.campaign_id || r.campaign_name || 'none'; m.set(k, [...(m.get(k) ?? []), r]); }
    out = [...m.entries()].map(([k, list]) => toGroup(k, list[0].campaign_name || (k === 'none' ? 'No campaign' : `Campaign ${k}`), list));
  }
  out.sort((a, b) => b.net_after_ads - a.net_after_ads);
  if (organic.length) out.push(toGroup('', NO_AD, organic));
  return out;
}
