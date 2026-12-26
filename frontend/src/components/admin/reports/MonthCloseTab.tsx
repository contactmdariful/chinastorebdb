import { useMemo, useState } from 'react';
import { CheckCircle2, Lock, LockOpen, Printer } from 'lucide-react';
import { toast } from 'sonner';
import { format, startOfMonth, subMonths } from '@/lib/bdDate';
import { taka, useCloseMonth, useFinanceClosings, useFinanceReport, type FinanceReport } from '@/hooks/useFinance';
import { exportToPdf } from '@/lib/exportPdf';
import { cn } from '@/lib/utils';
import ProfitWaterfall from '@/components/admin/finance/ProfitWaterfall';
import ConfirmDialog from '@/components/admin/list/ConfirmDialog';
import { needsAttention } from '@/lib/financePeriod';
import { Button } from '@/components/ui/button';
import { Card, CardContent } from '@/components/ui/card';
import { Skeleton } from '@/components/ui/skeleton';

const lastDay = (month: string) => { const [y, m] = month.split('-').map(Number); return format(new Date(Date.UTC(y, m, 0, 12)), 'yyyy-MM-dd'); };
const money = (n: number) => `${n < 0 ? '−' : ''}${taka(Math.abs(n))}`;

/** Month end: look at the month's numbers, tick off what is missing, close it. A closed month keeps the numbers it was closed with. */
export default function MonthCloseTab() {
  const months = useMemo(() => { const now = startOfMonth(new Date()); return Array.from({ length: 12 }, (_, i) => format(subMonths(now, i), 'yyyy-MM')); }, []);
  const [month, setMonth] = useState(months[1]);
  const [confirm, setConfirm] = useState<'close' | 'reopen' | null>(null);
  const closings = useFinanceClosings();
  const close = useCloseMonth();
  const isCurrent = month === months[0];
  const { data: live } = useFinanceReport({ startDate: `${month}-01`, endDate: lastDay(month) });
  const closed = closings.data?.find((c) => c.month === month);
  const shown: FinanceReport | undefined = closed?.snapshot ?? live;
  const flags = live ? needsAttention(live) : [];
  const drift = closed && live ? Math.round((live.net_profit - closed.net_profit) * 100) / 100 : 0;
  const label = format(new Date(`${month}-15T12:00:00+06:00`), 'MMMM yyyy');
  const run = (reopen: boolean) => close.mutate({ month, reopen }, {
    onSuccess: () => toast.success(reopen ? `${label} reopened` : `${label} closed`),
    onError: (e: Error) => toast.error(e.message || 'Could not do that'),
    onSettled: () => setConfirm(null),
  });

  return (
    <div className="space-y-4 report-print-area">
      <div className="flex flex-wrap gap-1.5 print:hidden">
        {months.map((m) => {
          const c = closings.data?.find((x) => x.month === m);
          return (
            <Button key={m} size="sm" variant={m === month ? 'default' : 'outline'} className="h-8 gap-1 text-xs" onClick={() => setMonth(m)}>
              {c && <Lock className="h-3 w-3" />}{format(new Date(`${m}-15T12:00:00+06:00`), 'MMM yy')}
            </Button>
          );
        })}
      </div>

      <div className="flex flex-wrap items-center justify-between gap-2">
        <div>
          <h3 className="text-lg font-semibold">{label}</h3>
          <p className="text-xs text-muted-foreground">{closed ? `Closed ${format(new Date(closed.closed_at.replace(' ', 'T') + 'Z'), 'd MMM yyyy')}${closed.closed_by ? ` by ${closed.closed_by}` : ''}` : isCurrent ? 'This month is still running. It can be closed after its last day.' : 'Open'}</p>
        </div>
        <div className="flex gap-2 print:hidden">
          <Button size="sm" variant="outline" className="gap-1.5" onClick={() => exportToPdf(`Month summary ${label}`)}><Printer className="h-3.5 w-3.5" />PDF</Button>
          {closed
            ? <Button size="sm" variant="outline" className="gap-1.5" onClick={() => setConfirm('reopen')}><LockOpen className="h-3.5 w-3.5" />Reopen</Button>
            : <Button size="sm" className="gap-1.5" disabled={isCurrent} onClick={() => setConfirm('close')}><Lock className="h-3.5 w-3.5" />Close month</Button>}
        </div>
      </div>

      {!closed && !isCurrent && (
        <Card><CardContent className="space-y-1.5 p-4 text-sm">
          <p className="font-medium">Before closing</p>
          {flags.length === 0 ? <p className="flex items-center gap-1.5 text-emerald-600"><CheckCircle2 className="h-4 w-4" />Nothing missing: every delivered order has a product cost and a courier charge, and ad spend is counted.</p>
            : <ul className="list-disc space-y-0.5 pl-5 text-amber-700 dark:text-amber-300">{flags.map((f) => <li key={f.text}>{f.text}</li>)}</ul>}
          <p className="text-xs text-muted-foreground">Expenses such as rent and salaries should be added on the Expenses page first.</p>
        </CardContent></Card>
      )}
      {closed && drift !== 0 && <p className="rounded-lg border border-amber-300 bg-amber-50 p-3 text-xs text-amber-900 dark:border-amber-700 dark:bg-amber-950/30 dark:text-amber-200">Since closing, live numbers moved by {money(drift)} (late courier statements, returns or edited orders). The figures below are the closed ones. Reopen and close again to take the new numbers.</p>}

      {!shown ? <Skeleton className="h-64 w-full" /> : (
        <>
          <div className="grid grid-cols-2 gap-3 lg:grid-cols-4">
            {[['Revenue', money(shown.revenue)], ['Delivered orders', String(shown.delivered_orders)], ['Ad spend', taka(shown.ad_spend)], ['Net profit', money(shown.net_profit)]].map(([k, v]) => (
              <Card key={k}><CardContent className="p-4"><p className="text-xs text-muted-foreground">{k}</p><p className={cn('mt-1 text-2xl font-bold tabular-nums', k === 'Net profit' && shown.net_profit < 0 && 'text-red-600')}>{v}</p></CardContent></Card>
            ))}
          </div>
          <ProfitWaterfall report={shown} />
        </>
      )}

      <ConfirmDialog open={confirm === 'close'} onOpenChange={(o) => !o && setConfirm(null)} title={`Close ${label}?`} confirmLabel="Close month"
        description="The month's profit numbers are saved as they are now. You can reopen it later if something needs fixing." onConfirm={() => run(false)} />
      <ConfirmDialog open={confirm === 'reopen'} onOpenChange={(o) => !o && setConfirm(null)} title={`Reopen ${label}?`} confirmLabel="Reopen"
        description="The saved numbers are removed and the month shows live numbers again." onConfirm={() => run(true)} />
    </div>
  );
}
