import { describe, expect, it } from 'vitest';
import type { FinanceOrderRow } from '@/hooks/useFinance';
import type { PurchaseRow } from '@/lib/purchasing';
import { ledgerRows, purchaseRows, salesRows } from './accountingExport';

const order = (o: Partial<FinanceOrderRow>): FinanceOrderRow => ({
  id: 'x', order_number: 101, status: 'delivered', kind: 'earned', created_at: '2026-12-20T05:00:00Z', delivered_at: '2026-12-22T09:00:00Z', sales: 1500, customer_shipping: 100,
  goods_cost: 800, extra_cost: 20, courier_charge: 120, courier_charge_known: true, courier_charge_source: null, cod_charge: 15, delivery_gap: null, profit: 545, missing_cost: false, total: 1600, ...o,
});

describe('accounting export rows', () => {
  it('lists delivered and returned orders only, with plain dates and 2-decimal money', () => {
    const rows = salesRows([order({}), order({ order_number: 102, kind: 'returned', delivered_at: null, profit: -140, courier_charge_known: false }), order({ order_number: 103, kind: 'pipeline' })]);
    expect(rows).toHaveLength(2);
    expect(rows[0]).toMatchObject({ Order: 101, 'Order date': '2026-12-20', 'Delivered on': '2026-12-22', Result: 'Delivered', Sales: '1500.00', Profit: '545.00', 'Courier charge is real': 'Yes' });
    expect(rows[1]).toMatchObject({ Result: 'Returned', 'Delivered on': '', Profit: '-140.00', 'Courier charge is real': 'Estimate' });
    expect(salesRows(undefined)).toEqual([]);
  });
  it('maps expenses and income', () => {
    const [e] = ledgerRows([{ amount: '2500.5', description: 'Rent', reference: null, payment_method: 'cash', is_paid: true, expense_date: '2026-12-05', category: { name_en: 'Office' } }]);
    expect(e).toMatchObject({ Date: '2026-12-05', Category: 'Office', Amount: '2500.50', Paid: 'Yes', 'Payment method': 'cash' });
    const [i] = ledgerRows([{ amount: 100, description: null, reference: 'r1', income_date: '2026-12-06', category: null }]);
    expect(i).toMatchObject({ Date: '2026-12-06', Category: '', Paid: '' });
  });
  it('keeps purchases in the period, drops cancelled, shows what is owed on received ones', () => {
    const p = (o: Partial<PurchaseRow>): PurchaseRow => ({ id: 'a', po_number: 1, supplier_id: 's', supplier_name: 'Guangzhou', status: 'received', ordered_at: '2026-12-10', expected_at: null, received_at: '2026-12-15 08:00:00', note: null, total: 10500, units: 10, paid: 4000, late: false, ...o });
    const rows = purchaseRows([p({}), p({ po_number: 2, status: 'cancelled' }), p({ po_number: 3, ordered_at: '2026-11-30' }), p({ po_number: 4, status: 'ordered', received_at: null })], '2026-12-01', '2026-12-31');
    expect(rows.map((r) => r.PO)).toEqual([1, 4]);
    expect(rows[0]).toMatchObject({ 'Still owed': '6500.00', Received: '2026-12-15' });
    expect(rows[1]['Still owed']).toBe('');
  });
});
