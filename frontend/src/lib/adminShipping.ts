import { isCartFreeShipping } from '@/hooks/useCartFreeShipping';

export function manualOrderTotals(
  items: Array<{ product: { id: string; price: number; free_shipping?: boolean }; variant?: { price?: number | null }; quantity: number }>,
  zone: 'inside_dhaka' | 'outside_dhaka' | null,
  rates: { inside_dhaka?: number; outside_dhaka?: number } | undefined,
  discount: number,
) {
  const subtotal = items.reduce((sum, item) => sum + (item.variant?.price ?? item.product.price) * item.quantity, 0);
  const freeShipping = isCartFreeShipping(items.map(i => i.product.id), new Set(items.filter(i => i.product.free_shipping).map(i => i.product.id)));
  const shippingCost = !zone || freeShipping ? 0 : rates?.[zone] ?? (zone === 'inside_dhaka' ? 60 : 120);
  const validDiscount = Math.max(0, Math.min(discount, subtotal));
  return { subtotal, shippingCost, validDiscount, total: subtotal + shippingCost - validDiscount, freeShipping };
}