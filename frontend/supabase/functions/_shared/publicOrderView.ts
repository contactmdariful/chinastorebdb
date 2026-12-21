// What the public order-tracking endpoint may return. Pure: no Deno, network or database here.
//
// Before: track-order returned every orders/order_items column (phone, full name and address,
// IP, device and ad IDs, internal notes …) for any order number, and order numbers are
// sequential — anyone could enumerate every customer's contact details. The tracking page and
// customer dashboard only render the fields below, so nothing visible is lost; name and address
// are masked so a real customer still recognises the order but no one can harvest them.

type Row = Record<string, unknown>;

const ORDER_FIELDS = [
  'id', 'order_number', 'status', 'created_at', 'updated_at', 'total', 'subtotal',
  'shipping_cost', 'shipping_zone', 'tracking_code',
] as const;
const ITEM_FIELDS = [
  'id', 'order_id', 'product_id', 'product_name', 'product_price', 'size', 'color', 'quantity', 'total',
] as const;

const pick = (row: Row, fields: readonly string[]) =>
  Object.fromEntries(fields.filter((f) => f in row).map((f) => [f, row[f]]));

/** "Rahim Uddin Ahmed" → "Rahim U*** A***"; one word keeps at most its first 2 characters. */
export function maskName(value: unknown): string {
  const words = String(value ?? '').trim().split(/\s+/).filter(Boolean);
  if (words.length === 0) return '';
  if (words.length === 1) return [...words[0]].slice(0, 2).join('') + '***';
  return [words[0], ...words.slice(1).map((w) => [...w][0] + '***')].join(' ');
}

/** Keeps only the last two address parts (usually area, district); otherwise a short prefix. */
export function maskAddress(value: unknown): string {
  const text = String(value ?? '').trim();
  if (!text) return '';
  const parts = text.split(/[,،\n]+/).map((p) => p.trim()).filter(Boolean);
  if (parts.length >= 3) return `***, ${parts.slice(-2).join(', ')}`;
  const chars = [...text];
  return chars.slice(0, Math.min(8, Math.ceil(chars.length / 3))).join('') + '***';
}

export function publicOrderView(order: Row, items: Row[], imageMap: Record<string, string>): Row {
  return {
    ...pick(order, ORDER_FIELDS),
    customer_name: maskName(order.customer_name),
    customer_address: maskAddress(order.customer_address),
    items: items
      .filter((item) => item.order_id === order.id)
      .map((item) => ({ ...pick(item, ITEM_FIELDS), image_url: imageMap[String(item.product_id)] || null })),
  };
}
