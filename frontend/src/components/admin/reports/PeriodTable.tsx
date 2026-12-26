import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from '@/components/ui/table';
import { cn } from '@/lib/utils';
import { taka, type FinanceSeries, type SeriesBy } from '@/hooks/useFinance';
import { margin, periodLabel } from '@/lib/financePeriod';

const money = (n: number) => (n === 0 ? '–' : taka(n));

/** Daily / weekly / monthly profit table: one row per period, a total row at the bottom. Loss shows in red. */
export default function PeriodTable({ series, by, onPick }: { series: FinanceSeries; by: SeriesBy; onPick?: (from: string, to: string) => void }) {
  const t = series.total;
  const cols: { label: string; cell: (r: FinanceSeries['total']) => string; cls?: string }[] = [
    { label: 'Placed', cell: (r) => String(r.orders_placed || '–') },
    { label: 'Delivered', cell: (r) => String(r.delivered || '–') },
    { label: 'Returned', cell: (r) => String(r.returned || '–') },
    { label: 'Revenue', cell: (r) => money(r.revenue) },
    { label: 'Product cost', cell: (r) => money(r.goods_cost) },
    { label: 'Courier + COD', cell: (r) => money(r.courier + r.cod) },
    { label: 'Delivery we paid', cell: (r) => (r.delivery_gap === 0 ? '–' : taka(r.delivery_gap)) },
    { label: 'Return loss', cell: (r) => money(Math.abs(r.return_loss)) },
    { label: 'Ad spend', cell: (r) => money(r.ad_spend) },
    { label: 'Expenses', cell: (r) => money(r.expenses) },
  ];
  const profit = (n: number) => <span className={cn('font-semibold', n < 0 ? 'text-red-600' : n > 0 ? 'text-emerald-600' : 'text-muted-foreground')}>{n < 0 ? `−${taka(-n)}` : taka(n)}</span>;
  const mg = (p: number, rev: number) => { const m = margin(p, rev); return m === null ? '–' : `${m}%`; };

  return (
    <div className="overflow-x-auto rounded-lg border">
      <Table>
        <TableHeader>
          <TableRow>
            <TableHead className="sticky left-0 z-10 bg-background min-w-[130px]">{by === 'day' ? 'Day' : by === 'week' ? 'Week (Sat–Fri)' : 'Month'}</TableHead>
            {cols.map((c) => <TableHead key={c.label} className="text-right whitespace-nowrap">{c.label}</TableHead>)}
            <TableHead className="text-right whitespace-nowrap">Net profit</TableHead>
            <TableHead className="text-right whitespace-nowrap">Margin</TableHead>
          </TableRow>
        </TableHeader>
        <TableBody>
          {series.rows.map((r) => {
            const quiet = r.orders_placed + r.delivered + r.returned + r.ad_spend + r.expenses === 0;
            return (
              <TableRow key={r.start} className={cn(quiet && 'text-muted-foreground', onPick && 'cursor-pointer hover:bg-muted/50')} onClick={onPick ? () => onPick(r.start, r.end) : undefined}>
                <TableCell className="sticky left-0 z-10 bg-background whitespace-nowrap font-medium">
                  {periodLabel(r, by)}{r.in_progress && <span className="ml-1.5 rounded bg-muted px-1.5 py-0.5 text-[10px] font-normal text-muted-foreground">so far</span>}
                </TableCell>
                {cols.map((c) => <TableCell key={c.label} className="text-right tabular-nums whitespace-nowrap">{c.cell(r)}</TableCell>)}
                <TableCell className="text-right tabular-nums whitespace-nowrap">{profit(r.net_profit)}</TableCell>
                <TableCell className="text-right tabular-nums text-muted-foreground">{mg(r.net_profit, r.revenue)}</TableCell>
              </TableRow>
            );
          })}
          <TableRow className="border-t-2 bg-muted/40 font-semibold hover:bg-muted/40">
            <TableCell className="sticky left-0 z-10 bg-muted/40">Total</TableCell>
            {cols.map((c) => <TableCell key={c.label} className="text-right tabular-nums whitespace-nowrap">{c.cell(t)}</TableCell>)}
            <TableCell className="text-right tabular-nums whitespace-nowrap">{profit(t.net_profit)}</TableCell>
            <TableCell className="text-right tabular-nums">{mg(t.net_profit, t.revenue)}</TableCell>
          </TableRow>
        </TableBody>
      </Table>
    </div>
  );
}
