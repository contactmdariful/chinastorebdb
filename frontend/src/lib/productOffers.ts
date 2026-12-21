/** True while a saved offer end time is still ahead. */
export const isOfferLive = (offerEndsAt: string | null | undefined, now = Date.now()) =>
  !!offerEndsAt && Number.isFinite(Date.parse(offerEndsAt)) && Date.parse(offerEndsAt) > now;

/**
 * Price offer facts for a product. "Limited offer" is only claimed when the product has a real end time
 * (products.offer_ends_at) that has not passed; a discount alone is not a limited offer.
 */
export function productOffers(price: number, comparePrice: number | null | undefined, freeShipping: boolean | null | undefined, offerEndsAt?: string | null) {
  const discounted = price >= 0 && typeof comparePrice === 'number' && comparePrice > price;
  return {
    discountPercent: discounted ? Math.round(((comparePrice - price) / comparePrice) * 100) : 0,
    savings: discounted ? comparePrice - price : 0,
    freeShipping: freeShipping === true,
    limitedOffer: discounted && isOfferLive(offerEndsAt),
  };
}
