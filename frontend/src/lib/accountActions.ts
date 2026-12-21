import { toast } from 'sonner';
import type { CartItem } from '@/contexts/CartContext';
import type { PortalOrder } from '@/lib/customerPortal';

/** The printable invoice (order id is its access key, same link the order confirmation gives). */
export const invoiceUrl = (o: Pick<PortalOrder, 'order_number' | 'id'>) => `/invoice/${encodeURIComponent(o.order_number)}?k=${encodeURIComponent(o.id)}`;

/** Puts an old order's items back in the cart at today's price (checkout re-prices them), then continues. */
export function reorder(o: PortalOrder, addItem: (i: CartItem) => void, then: () => void) {
  const items = o.items.filter((i) => i.product_id);
  if (items.length === 0) { toast.error('These items are no longer available'); return; }
  items.forEach((i) => addItem({ productId: i.product_id, productName: i.product_name, price: i.product_price, size: i.size || undefined, color: i.color || undefined, quantity: i.quantity, imageUrl: i.image_url ?? undefined }));
  toast.success('Items added to your cart');
  then();
}
