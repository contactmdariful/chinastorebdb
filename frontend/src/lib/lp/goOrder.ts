/** Scrolls to the order form of the landing page and tells it a visitor pressed an order button (AddToCart + InitiateCheckout). */
export function goOrder() {
  try { window.dispatchEvent(new Event('zb:lp-order')); } catch { /* tracking only */ }
  document.getElementById('order')?.scrollIntoView({ behavior: 'smooth', block: 'start' });
}
