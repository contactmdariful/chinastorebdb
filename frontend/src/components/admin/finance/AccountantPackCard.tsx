import { useState } from 'react';
import { Download, Loader2 } from 'lucide-react';
import { toast } from 'sonner';
import { Button } from '@/components/ui/button';
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card';
import { supabase } from '@/integrations/supabase/client';
import { downloadCsv } from '@/lib/csv';
import { LEDGER_COLUMNS, PURCHASE_COLUMNS, SALES_COLUMNS, ledgerRows, purchaseRows, salesRows } from '@/lib/accountingExport';
import type { FinanceOrderRow, FinanceRange } from '@/hooks/useFinance';

type Kind = 'sales' | 'expenses' | 'income' | 'purchases';
const LABEL: Record<Kind, string> = { sales: 'Sales & profit', expenses: 'Expenses', income: 'Other income', purchases: 'Purchases' };

/** CSV files for the accountant, for the period chosen above: opens in Excel / Google Sheets. */
export default function AccountantPackCard({ range, orders }: { range: FinanceRange; orders: FinanceOrderRow[] | undefined }) {
  const [busy, setBusy] = useState<Kind | null>(null);
  const tag = `${range.startDate}_to_${range.endDate}`;

  const run = async (kind: Kind) => {
    setBusy(kind);
    try {
      let rows: Array<Record<string, unknown>> = [];
      let cols: string[] = [];
      if (kind === 'sales') { rows = salesRows(orders); cols = SALES_COLUMNS; }
      if (kind === 'expenses' || kind === 'income') {
        const table = kind === 'expenses' ? 'expenses' : 'incomes';
        const dateCol = kind === 'expenses' ? 'expense_date' : 'income_date';
        const catTable = kind === 'expenses' ? 'expense_categories' : 'income_categories';
        const sel = kind === 'expenses' ? `amount, description, reference, payment_method, is_paid, ${dateCol}, category:${catTable}(name_en)` : `amount, description, reference, ${dateCol}, category:${catTable}(name_en)`;
        const { data, error } = await supabase.from(table as never).select(sel).gte(dateCol, range.startDate).lte(dateCol, range.endDate).order(dateCol).limit(5000);
        if (error) throw error;
        rows = ledgerRows((data ?? []) as never);
        cols = LEDGER_COLUMNS;
      }
      if (kind === 'purchases') {
        const { data, error } = await supabase.functions.invoke('purchasing', { body: { action: 'overview' } });
        if (error || (data as { error?: string })?.error) throw new Error((data as { error?: string })?.error || 'Could not load purchases');
        rows = purchaseRows((data as { orders: never[] }).orders, range.startDate, range.endDate);
        cols = PURCHASE_COLUMNS;
      }
      if (!rows.length) return void toast.info(`No ${LABEL[kind].toLowerCase()} in this period`);
      downloadCsv(`${kind}-${tag}.csv`, rows, cols);
    } catch (e) {
      toast.error(e instanceof Error ? e.message : 'Could not build the file');
    } finally {
      setBusy(null);
    }
  };

  return (
    <Card>
      <CardHeader className="pb-2"><CardTitle className="text-base">Files for your accountant</CardTitle></CardHeader>
      <CardContent className="space-y-2">
        <p className="text-sm text-muted-foreground">CSV for {range.startDate} to {range.endDate}: opens in Excel or Google Sheets.</p>
        <div className="flex flex-wrap gap-2">
          {(Object.keys(LABEL) as Kind[]).map((k) => (
            <Button key={k} size="sm" variant="outline" className="gap-1.5" disabled={busy !== null} onClick={() => run(k)}>
              {busy === k ? <Loader2 className="h-4 w-4 animate-spin" /> : <Download className="h-4 w-4" />}{LABEL[k]}
            </Button>
          ))}
        </div>
      </CardContent>
    </Card>
  );
}
