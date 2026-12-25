/** Orders grouped by where they came from (channel, and campaign › ad set › ad), with optional ad spend joined in. */
export interface SrcOrder {
  status: string; total: number | string | null; src_channel?: string | null; utm_campaign?: string | null; utm_term?: string | null;
  utm_content?: string | null; campaign_id?: string | null; adset_id?: string | null; ad_id?: string | null;
}
export interface Spend { ad_id: string; ad_name?: string | null; adset_name?: string | null; campaign_name?: string | null; campaign_id?: string | null; adset_id?: string | null; spend: number }

export interface Row {
  key: string; channel: string; campaign: string; adset: string; ad: string; ad_id: string | null;
  orders: number; confirmed: number; delivered: number; returned: number; cancelled: number; pending: number;
  deliveredRevenue: number; spend: number | null;
}

const CONFIRMED = new Set(['confirmed', 'shipped', 'partial_delivered', 'delivered', 'returned']);
const empty = (key: string, channel: string, campaign = '', adset = '', ad = '', ad_id: string | null = null): Row =>
  ({ key, channel, campaign, adset, ad, ad_id, orders: 0, confirmed: 0, delivered: 0, returned: 0, cancelled: 0, pending: 0, deliveredRevenue: 0, spend: null });

function add(r: Row, o: SrcOrder) {
  r.orders++;
  if (CONFIRMED.has(o.status)) r.confirmed++;
  if (o.status === 'delivered' || o.status === 'partial_delivered') { r.delivered++; r.deliveredRevenue += Number(o.total) || 0; }
  if (o.status === 'returned') r.returned++;
  if (o.status === 'cancelled') r.cancelled++;
  if (o.status === 'pending') r.pending++;
}

const counted = (o: SrcOrder) => o.status !== 'abandoned' && o.status !== 'incomplete';

export function byChannel(orders: SrcOrder[]): Row[] {
  const m = new Map<string, Row>();
  for (const o of orders.filter(counted)) {
    const ch = o.src_channel || 'unknown';
    if (!m.has(ch)) m.set(ch, empty(ch, ch));
    add(m.get(ch)!, o);
  }
  return [...m.values()].sort((a, b) => b.orders - a.orders);
}

/** One row per ad (by ad id, else by ad name); ads with spend but no orders are listed too. */
export function byAd(orders: SrcOrder[], spend: Spend[] = []): Row[] {
  const m = new Map<string, Row>();
  const keyOf = (adId?: string | null, name?: string | null, campaign?: string | null) => adId ? `id:${adId}` : `n:${campaign || ''}|${name || ''}`;
  for (const o of orders.filter(counted)) {
    if (!o.src_channel?.endsWith('_ad') && !o.ad_id && !o.utm_campaign) continue;
    const k = keyOf(o.ad_id, o.utm_content, o.utm_campaign);
    if (!m.has(k)) m.set(k, empty(k, o.src_channel || 'other', o.utm_campaign || '', o.utm_term || '', o.utm_content || (o.ad_id ? `Ad ${o.ad_id}` : '(no ad name)'), o.ad_id || null));
    add(m.get(k)!, o);
  }
  for (const s of spend) {
    const k = `id:${s.ad_id}`;
    if (!m.has(k)) m.set(k, empty(k, 'facebook_ad', s.campaign_name || '', s.adset_name || '', s.ad_name || `Ad ${s.ad_id}`, s.ad_id));
    const r = m.get(k)!;
    r.spend = (r.spend ?? 0) + (Number(s.spend) || 0);
    if (s.ad_name) r.ad = s.ad_name;
    if (s.adset_name) r.adset = s.adset_name;
    if (s.campaign_name) r.campaign = s.campaign_name;
  }
  return [...m.values()].sort((a, b) => (b.spend ?? 0) - (a.spend ?? 0) || b.orders - a.orders);
}

export const perDelivered = (r: Row) => (r.spend != null && r.delivered > 0 ? r.spend / r.delivered : null);
export const roas = (r: Row) => (r.spend ? r.deliveredRevenue / r.spend : null);
export const rate = (n: number, d: number) => (d ? Math.round((n / d) * 100) : null);
