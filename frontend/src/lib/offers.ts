/** Offer rules as the checkout and the admin see them (the server decides prices; see App\Support\Orders\Offers). */
export interface OfferQuote {
  discount: number;
  discount_name: string | null;
  free_shipping: boolean;
  free_shipping_name: string | null;
  next: { kind: 'discount' | 'free_shipping'; remaining: number; reward: string } | null;
}

export const NO_OFFER: OfferQuote = { discount: 0, discount_name: null, free_shipping: false, free_shipping_name: null, next: null };

/** "আর ৳৩০০ কিনলে ফ্রি ডেলিভারি": the nudge under the order summary, or null when there is nothing left to reach. */
export function nextStepText(next: OfferQuote['next'], taka: (n: number) => string): string | null {
  if (!next || !(next.remaining > 0)) return null;
  return `আর ${taka(Math.ceil(next.remaining))} কিনলে ${next.reward}`;
}

/** Share of the way to the next step (0-100), for the thin progress bar. */
export function progressPercent(subtotal: number, next: OfferQuote['next']): number {
  if (!next || !(next.remaining > 0)) return 100;
  const target = subtotal + next.remaining;
  return Math.max(0, Math.min(100, Math.round((subtotal / target) * 100)));
}

/** The add-on checkout offers ("add this for ৳99"). */
export interface OrderBump { offer_id: string; product_id: string; name: string; image_url: string | null; price: number; regular_price: number; headline: string }

/** The line next to the checkbox: the admin's headline, or "৳99-এ এটাও যোগ করুন". */
export function bumpText(b: Pick<OrderBump, 'headline' | 'price'>, taka: (n: number) => string): string {
  return b.headline.trim() || `${taka(b.price)}-এ এটাও যোগ করুন`;
}

export interface OfferTier { min: number; kind: 'percent' | 'amount'; value: number }
export interface AdminOffer {
  id: string; name: string; type: 'cart_discount' | 'free_shipping' | 'order_bump' | 'buy_x_get_y' | 'bundle';
  config: { tiers?: OfferTier[]; max_discount?: number | null; min?: number; zone?: 'all' | 'inside_dhaka' | 'outside_dhaka'; product_id?: string; price?: number; headline?: string;
    buy_product_id?: string; buy_qty?: number; get_product_id?: string; get_qty?: number; percent?: number; items?: { product_id: string; qty: number }[] };
  is_active: boolean; stack_coupon: boolean; priority: number; starts_at: string | null; ends_at: string | null;
  uses: number; discount_given: number; revenue: number; aov: number | null;
}

/** One line describing a rule for the admin list. */
export function describeOffer(o: Pick<AdminOffer, 'type' | 'config'>, productName?: string | ((id?: string) => string | undefined)): string {
  const nameOf = (id?: string) => (typeof productName === 'function' ? productName(id) : undefined) ?? 'product';
  if (o.type === 'buy_x_get_y') {
    const c = o.config;
    const reward = (c.percent ?? 100) >= 100 ? 'free' : `${c.percent}% off`;
    return `Buy ${c.buy_qty ?? 1} ${nameOf(c.buy_product_id)}, get ${c.get_qty ?? 1} ${nameOf(c.get_product_id)} ${reward}`;
  }
  if (o.type === 'bundle') {
    return `${(o.config.items ?? []).map((r) => `${r.qty}× ${nameOf(r.product_id)}`).join(' + ')} for ৳${o.config.price ?? 0}`;
  }
  if (o.type === 'order_bump') {
    const n = typeof productName === 'string' ? productName : typeof productName === 'function' ? productName(o.config.product_id) : undefined;
    return `Add-on${n ? ` "${n}"` : ''} for ৳${o.config.price ?? 0}${o.config.min ? `, when the cart is ৳${o.config.min}+` : ''}`;
  }
  if (o.type === 'free_shipping') {
    const z = o.config.zone === 'inside_dhaka' ? ' (inside Dhaka)' : o.config.zone === 'outside_dhaka' ? ' (outside Dhaka)' : '';
    return `Free delivery from ৳${o.config.min ?? 0}${z}`;
  }
  return (o.config.tiers ?? []).map((t) => `৳${t.min}+ → ${t.kind === 'percent' ? `${t.value}%` : `৳${t.value}`} off`).join(' · ');
}
