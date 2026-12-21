/**
 * "Buy more, pay less per item" (Admin → Products → Quantity offer). Same rule as the server
 * (backend/app/Support/Orders/QuantityPricing.php): the unit price is the price of the largest tier whose
 * quantity is at most the line's quantity, and only when it is lower than the normal price.
 */
export interface QuantityTier { qty: number; price: number }

export function normalizeTiers(raw: unknown): QuantityTier[] {
  if (!Array.isArray(raw)) return [];
  const byQty = new Map<number, QuantityTier>();
  for (const t of raw) {
    const qty = Math.trunc(Number((t as QuantityTier)?.qty));
    const price = Math.round(Number((t as QuantityTier)?.price) * 100) / 100;
    if (qty >= 2 && qty <= 100 && price > 0) byQty.set(qty, { qty, price });
  }
  return [...byQty.values()].sort((a, b) => a.qty - b.qty);
}

export function unitPrice(basePrice: number, tiers: unknown, qty: number): number {
  let unit = basePrice;
  for (const t of normalizeTiers(tiers)) if (qty >= t.qty && t.price < unit) unit = t.price;
  return unit;
}

export function lineTotal(item: { price: number; quantity: number; tiers?: unknown }): number {
  return Math.round(unitPrice(item.price, item.tiers, item.quantity) * item.quantity * 100) / 100;
}
