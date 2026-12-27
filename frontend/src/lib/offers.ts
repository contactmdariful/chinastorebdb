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

export interface OfferTier { min: number; kind: 'percent' | 'amount'; value: number }
export interface AdminOffer {
  id: string; name: string; type: 'cart_discount' | 'free_shipping';
  config: { tiers?: OfferTier[]; max_discount?: number | null; min?: number; zone?: 'all' | 'inside_dhaka' | 'outside_dhaka' };
  is_active: boolean; stack_coupon: boolean; priority: number; starts_at: string | null; ends_at: string | null;
  uses: number; discount_given: number; revenue: number; aov: number | null;
}

/** One line describing a rule for the admin list. */
export function describeOffer(o: Pick<AdminOffer, 'type' | 'config'>): string {
  if (o.type === 'free_shipping') {
    const z = o.config.zone === 'inside_dhaka' ? ' (inside Dhaka)' : o.config.zone === 'outside_dhaka' ? ' (outside Dhaka)' : '';
    return `Free delivery from ৳${o.config.min ?? 0}${z}`;
  }
  return (o.config.tiers ?? []).map((t) => `৳${t.min}+ → ${t.kind === 'percent' ? `${t.value}%` : `৳${t.value}`} off`).join(' · ');
}
