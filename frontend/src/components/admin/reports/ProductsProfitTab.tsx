import { useMemo, useState } from 'react';
import { AlertTriangle } from 'lucide-react';
import type { DateRange } from '@/hooks/useReports';
import { taka, useFinanceBreakdown } from '@/hooks/useFinance';
import { exportToCsv } from '@/lib/exportCsv';
import { exportToPdf } from '@/lib/exportPdf';
import { cn } from '@/lib/utils';
import ReportDateFilter from './ReportDateFilter';
import { Skeleton } from '@/components/ui/skeleton';
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from '@/components/ui/table';

const pct = (a: number, b: number) => (b > 0 ? `${Math.round((a / b) * 1000) / 10}%` : '–');

/** Which products make money: units delivered × (price − product cost − packaging), and how many came back. */
export default function ProductsProfitTab({ dateRange, onDateChange }: { dateRange: DateRange; onDateChange: (r: DateRange) => void }) {
  const [search, setSearch] = useState('');
  const { data, isLoading } = useFinanceBreakdown('products', { startDate: dateRange.from, endDate: dateRange.to });
  const rows = useMemo(() => (data?.rows ?? []).filter((r) => r.name.toLowerCase().includes(search.trim().toLowerCase())), [data, search]);
  const t = rows.reduce((a, r) => ({ units: a.units + r.units, sales: a.sales + r.sales, cost: a.cost + r.cost, gross: a.gross + r.gross_profit, ret: a.ret + r.returned_units }), { units: 0, sales: 0, cost: 0, gross: 0, ret: 0 });
  const money = (n: number) => `${n < 0 ? '−' : ''}${taka(Math.abs(n))}`;

  return (
    <div className="space-y-4 report-print-area">
      <ReportDateFilter dateRange={dateRange} onDateChange={onDateChange} search={search} onSearchChange={setSearch} onExportPdf={() => exportToPdf('Profit by product')}
        onExport={() => exportToCsv('profit-by-product', rows, [
          { key: 'name', label: 'Product' }, { key: 'orders', label: 'Orders' }, { key: 'units', label: 'Units delivered' }, { key: 'sales', label: 'Sales' }, { key: 'cost', label: 'Product + packaging cost' },
          { key: 'gross_profit', label: 'Profit before delivery and ads' }, { key: 'returned_units', label: 'Units returned' },
        ])} />
      <p className="text-xs text-muted-foreground">Delivered units on their delivery day, returns on the day they came back. Profit here is price − product cost − packaging, before order discounts, delivery, COD fee and ads: the net profit is on the Profit &amp; Loss page.</p>
      {isLoading ? <Skeleton className="h-64 w-full" /> : (
        <div className="overflow-x-auto rounded-lg border">
          <Table>
            <TableHeader><TableRow>
              <TableHead className="sticky left-0 z-10 min-w-[180px] bg-background">Product</TableHead>
              {['Orders', 'Units', 'Sales', 'Cost', 'Profit', 'Margin', 'Returned', 'Return rate'].map((h) => <TableHead key={h} className="whitespace-nowrap text-right">{h}</TableHead>)}
            </TableRow></TableHeader>
            <TableBody>
              {rows.length === 0 && <TableRow><TableCell colSpan={9} className="py-8 text-center text-muted-foreground">No delivered or returned products in these dates</TableCell></TableRow>}
              {rows.map((r) => (
                <TableRow key={r.product_id}>
                  <TableCell className="sticky left-0 z-10 bg-background font-medium">
                    {r.name}{r.missing_cost && <span title="Some units have no product cost, so the profit looks higher than it is" className="ml-1.5 inline-flex align-middle text-amber-600"><AlertTriangle className="h-3.5 w-3.5" /></span>}
                  </TableCell>
                  <TableCell className="text-right tabular-nums">{r.orders}</TableCell>
                  <TableCell className="text-right tabular-nums">{r.units}</TableCell>
                  <TableCell className="text-right tabular-nums">{taka(r.sales)}</TableCell>
                  <TableCell className="text-right tabular-nums">{taka(r.cost)}</TableCell>
                  <TableCell className={cn('text-right font-semibold tabular-nums', r.gross_profit < 0 ? 'text-red-600' : 'text-emerald-600')}>{money(r.gross_profit)}</TableCell>
                  <TableCell className="text-right tabular-nums text-muted-foreground">{pct(r.gross_profit, r.sales)}</TableCell>
                  <TableCell className="text-right tabular-nums">{r.returned_units || '–'}</TableCell>
                  <TableCell className={cn('text-right tabular-nums', r.returned_units / Math.max(1, r.units + r.returned_units) > 0.3 && 'font-medium text-red-600')}>{pct(r.returned_units, r.units + r.returned_units)}</TableCell>
                </TableRow>
              ))}
              {rows.length > 0 && (
                <TableRow className="border-t-2 bg-muted/40 font-semibold hover:bg-muted/40">
                  <TableCell className="sticky left-0 z-10 bg-muted/40">Total</TableCell><TableCell />
                  <TableCell className="text-right tabular-nums">{t.units}</TableCell><TableCell className="text-right tabular-nums">{taka(t.sales)}</TableCell>
                  <TableCell className="text-right tabular-nums">{taka(t.cost)}</TableCell><TableCell className="text-right tabular-nums">{money(t.gross)}</TableCell>
                  <TableCell className="text-right tabular-nums">{pct(t.gross, t.sales)}</TableCell><TableCell className="text-right tabular-nums">{t.ret || '–'}</TableCell>
                  <TableCell className="text-right tabular-nums">{pct(t.ret, t.units + t.ret)}</TableCell>
                </TableRow>
              )}
            </TableBody>
          </Table>
        </div>
      )}
    </div>
  );
}
