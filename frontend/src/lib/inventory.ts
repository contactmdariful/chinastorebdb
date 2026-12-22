/** Inventory page numbers. "on_hand" is what is in the warehouse; it drops only when a parcel is shipped. */
export interface InventoryRow {
  variant_id: string; product_id: string; name: string; sku: string | null; size: string | null; color: string | null; hex: string | null;
  cost: number | null; available: number; reserved: number; pending: number; confirmed: number; on_hand: number; in_courier: number; returning: number; damaged: number;
}

export interface ReturnRow {
  id: string; order_number: number | string | null; customer_name: string; customer_phone: string; status: string;
  return_status: string | null; items: { name: string; quantity: number }[];
}

export interface Movement {
  id: string; variant_id: string; name: string | null; size: string | null; color: string | null; adjustment: number | null;
  previous_stock: number; new_stock: number; reason: string | null; notes: string | null; created_at: string;
}

export const LOW_STOCK = 5;

export type StockFilter = 'all' | 'low' | 'out';

/** Low / out are judged on what can still be sold, so a fully reserved item also asks for restock. */
export function matchesStock(r: InventoryRow, filter: StockFilter, search: string): boolean {
  const q = search.trim().toLowerCase();
  if (q && ![r.name, r.sku, r.size, r.color].some((v) => v?.toLowerCase().includes(q))) return false;
  if (filter === 'out') return r.available <= 0;
  if (filter === 'low') return r.available > 0 && r.available <= LOW_STOCK;
  return true;
}

export function totals(rows: InventoryRow[]) {
  const sum = (f: (r: InventoryRow) => number) => rows.reduce((n, r) => n + f(r), 0);
  return {
    onHand: sum((r) => r.on_hand), reserved: sum((r) => r.reserved), pending: sum((r) => r.pending), confirmed: sum((r) => r.confirmed), inCourier: sum((r) => r.in_courier), returning: sum((r) => r.returning),
    value: sum((r) => Math.max(0, r.on_hand) * (r.cost ?? 0)), noCost: rows.filter((r) => r.cost === null).length,
    out: rows.filter((r) => r.available <= 0).length, low: rows.filter((r) => r.available > 0 && r.available <= LOW_STOCK).length,
    // damaged is counted per product, so take it once per product
    damaged: [...new Map(rows.map((r) => [r.product_id, r.damaged])).values()].reduce((a, b) => a + b, 0),
  };
}

export const REASON_LABEL: Record<string, string> = {
  restock: 'নতুন মাল (Restock)', correction: 'হিসাব সংশোধন', damaged: 'নষ্ট মাল', returned: 'রিটার্ন রিসিভ', lost: 'হারানো', other: 'অন্যান্য',
  shipped: 'Ship হয়েছে', shipment_undone: 'Ship বাতিল', order_cancelled: 'অর্ডার ক্যানসেল', order_deleted: 'অর্ডার ডিলিট',
};

export function toCsv(rows: InventoryRow[]): string {
  // A leading = + - @ would be run as a formula by spreadsheets.
  const cell = (v: unknown) => {
    const s = String(v ?? '');
    return `"${(typeof v === 'string' && /^[=+\-@]/.test(s) ? `'${s}` : s).replace(/"/g, '""')}"`;
  };
  const head = ['Product', 'SKU', 'Size', 'Color', 'In warehouse', 'Reserved', 'Available', 'With courier', 'Returning', 'Unit cost'];
  return [head, ...rows.map((r) => [r.name, r.sku, r.size, r.color, r.on_hand, r.reserved, r.available, r.in_courier, r.returning, r.cost])]
    .map((line) => line.map(cell).join(',')).join('\n');
}
