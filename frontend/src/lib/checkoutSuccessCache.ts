/**
 * What the success page may show at once, kept in the tab only until that page reads it: the order number, the
 * total and the products. Never the customer's name, phone or address (the page asks the server for those with
 * the order's access key). Optional: a blocked browser cache must never turn a saved order into a failure.
 */
export interface CheckoutSuccessSummary {
  orderNumber: string;
  total: number;
  items: Array<{ productName: string; quantity: number; price: number }>;
}

export const successSummary = (s: CheckoutSuccessSummary): CheckoutSuccessSummary => ({
  orderNumber: s.orderNumber,
  total: s.total,
  items: s.items.map((i) => ({ productName: i.productName, quantity: i.quantity, price: i.price })),
});

export const cacheCheckoutSuccess = (orderNumber: string, data: CheckoutSuccessSummary): void => {
  try { sessionStorage.setItem(`order_success_${orderNumber}`, JSON.stringify(successSummary(data))); } catch {}
};

export const readCheckoutSuccess = (orderNumber: string): CheckoutSuccessSummary | null => {
  try {
    const key = `order_success_${orderNumber}`;
    const raw = sessionStorage.getItem(key);
    if (!raw) return null;
    const data = JSON.parse(raw) as CheckoutSuccessSummary;
    sessionStorage.removeItem(key);
    return data;
  } catch { return null; }
};
