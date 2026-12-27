/**
 * Scrolls to the order form of the landing page. AddToCart and InitiateCheckout are NOT sent here: they go out when the
 * visitor first clicks or types in the order form (InlineOrder), so the audience only holds people who started an order.
 */
export function goOrder() {
  document.getElementById('order')?.scrollIntoView({ behavior: 'smooth', block: 'start' });
}
