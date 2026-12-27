import type { FinanceOrderRow } from '@/hooks/useFinance';
import type { PurchaseRow } from '@/lib/purchasing';

const KIND: Record<FinanceOrderRow['kind'], string> = { earned: 'Delivered', returned: 'Returned', pipeline: 'On the way', other: 'Other' };
const n2 = (v: number | null | undefined) => (v === null || v === undefined ? '' : (Math.round(Number(v) * 100) / 100).toFixed(2));
const day = (s: string | null) => (s ? s.slice(0, 10) : '');

export const SALES_COLUMNS = ['Order', 'Order date', 'Delivered on', 'Result', 'Sales', 'Customer shipping', 'Product cost', 'Packaging/other cost', 'Courier charge', 'Courier charge is real', 'COD fee', 'Profit'];

/** One line per order in the period, the way the accountant needs it (money only counts when delivered; returns show their loss). */
export function salesRows(orders: FinanceOrderRow[] | undefined) {
  return (orders ?? []).filter((o) => o.kind === 'earned' || o.kind === 'returned').map((o) => ({
    Order: o.order_number ?? '', 'Order date': day(o.created_at), 'Delivered on': day(o.delivered_at), Result: KIND[o.kind], Sales: n2(o.sales),
    'Customer shipping': n2(o.customer_shipping), 'Product cost': n2(o.goods_cost), 'Packaging/other cost': n2(o.extra_cost), 'Courier charge': n2(o.courier_charge),
    'Courier charge is real': o.courier_charge_known ? 'Yes' : 'Estimate', 'COD fee': n2(o.cod_charge), Profit: n2(o.profit),
  }));
}

export const LEDGER_COLUMNS = ['Date', 'Category', 'Amount', 'Description', 'Reference', 'Payment method', 'Paid'];
interface LedgerRaw { amount: number | string; description: string | null; reference: string | null; payment_method?: string | null; is_paid?: boolean | null; expense_date?: string; income_date?: string; category?: { name_en: string } | null }

export function ledgerRows(rows: LedgerRaw[]) {
  return rows.map((r) => ({
    Date: r.expense_date ?? r.income_date ?? '', Category: r.category?.name_en ?? '', Amount: n2(Number(r.amount)), Description: r.description ?? '', Reference: r.reference ?? '',
    'Payment method': r.payment_method ?? '', Paid: r.is_paid === undefined || r.is_paid === null ? '' : r.is_paid ? 'Yes' : 'No',
  }));
}

export const PURCHASE_COLUMNS = ['PO', 'Supplier', 'Status', 'Ordered', 'Received', 'Units', 'Total', 'Paid', 'Still owed'];
export function purchaseRows(orders: PurchaseRow[], from: string, to: string) {
  return orders.filter((o) => o.status !== 'cancelled' && o.ordered_at >= from && o.ordered_at <= to).map((o) => ({
    PO: o.po_number, Supplier: o.supplier_name, Status: o.status === 'received' ? 'Received' : 'On order', Ordered: o.ordered_at, Received: day(o.received_at),
    Units: o.units, Total: n2(o.total), Paid: n2(o.paid), 'Still owed': o.status === 'received' ? n2(Math.max(0, o.total - o.paid)) : '',
  }));
}
