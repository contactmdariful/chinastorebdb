import { Loader2, RefreshCw, Wallet } from 'lucide-react';
import { toast } from 'sonner';
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card';
import { Button } from '@/components/ui/button';
import { Skeleton } from '@/components/ui/skeleton';
import { format } from '@/lib/bdDate';
import { taka, useCourierPayments, useSyncCourierPayments } from '@/hooks/useFinance';

/** Steadfast payouts read from its API every hour: cash collected, delivery charges and COD fee taken, money received. */
export default function CourierPaymentsCard() {
  const { data, isLoading } = useCourierPayments();
  const sync = useSyncCourierPayments();
  const run = () => sync.mutate(false, {
    onSuccess: (r) => {
      if (r.errors.length) toast.error(r.errors[0]);
      else toast.success(r.fetched ? `${r.fetched} payout${r.fetched === 1 ? '' : 's'} read · ${r.orders_updated} orders updated` : 'Already up to date');
    },
    onError: (e: Error) => toast.error(e.message || 'Could not reach Steadfast'),
  });
  const rows = data ?? [];
  const sum = (k: 'amount' | 'due_bills' | 'charges' | 'total') => rows.reduce((t, r) => t + r[k], 0);

  return (
    <Card>
      <CardHeader className="gap-2 pb-3 sm:flex-row sm:items-start sm:justify-between sm:space-y-0">
        <div>
          <CardTitle className="flex items-center gap-2 text-base"><Wallet className="h-4 w-4" />Steadfast payouts</CardTitle>
          <CardDescription>Read from Steadfast every hour. Delivery charges and COD fee go onto each order automatically.</CardDescription>
        </div>
        <Button size="sm" variant="outline" className="shrink-0 gap-1.5" onClick={run} disabled={sync.isPending}>
          {sync.isPending ? <Loader2 className="h-3.5 w-3.5 animate-spin" /> : <RefreshCw className="h-3.5 w-3.5" />}Sync now
        </Button>
      </CardHeader>
      <CardContent>
        {isLoading ? <Skeleton className="h-40 w-full" /> : rows.length === 0 ? (
          <p className="py-6 text-center text-sm text-muted-foreground">No payouts read yet — press Sync now.</p>
        ) : (
          <div className="max-h-[360px] overflow-auto rounded border">
            <table className="w-full min-w-[620px] text-xs">
              <thead className="sticky top-0 bg-muted"><tr className="text-left">
                <th className="p-2">Paid</th><th className="p-2">Payout</th><th className="p-2 text-right">Parcels</th><th className="p-2 text-right">Cash collected</th>
                <th className="p-2 text-right">Delivery charges</th><th className="p-2 text-right">COD fee</th><th className="p-2 text-right">Received</th>
              </tr></thead>
              <tbody>
                {rows.map((p) => (
                  <tr key={p.payment_id} className="border-t">
                    <td className="whitespace-nowrap p-2">{p.paid_at ? format(new Date(p.paid_at.replace(' ', 'T') + 'Z'), 'dd MMM yy') : <span className="text-amber-600">{p.status || 'pending'}</span>}</td>
                    <td className="p-2 font-mono">{p.payment_id}</td>
                    <td className="p-2 text-right tabular-nums">{p.parcels}{p.matched_orders < p.parcels && <span className="text-muted-foreground" title="Parcels not found among our orders"> ({p.matched_orders} ours)</span>}</td>
                    <td className="p-2 text-right tabular-nums">{taka(p.amount)}</td>
                    <td className="p-2 text-right tabular-nums">{taka(p.due_bills)}</td>
                    <td className="p-2 text-right tabular-nums">{taka(p.charges)}</td>
                    <td className="p-2 text-right font-semibold tabular-nums">{taka(p.total)}</td>
                  </tr>
                ))}
              </tbody>
              <tfoot className="sticky bottom-0 bg-muted font-semibold"><tr>
                <td className="p-2" colSpan={3}>{rows.length} payouts</td>
                <td className="p-2 text-right tabular-nums">{taka(sum('amount'))}</td>
                <td className="p-2 text-right tabular-nums">{taka(sum('due_bills'))}</td>
                <td className="p-2 text-right tabular-nums">{taka(sum('charges'))}</td>
                <td className="p-2 text-right tabular-nums">{taka(sum('total'))}</td>
              </tr></tfoot>
            </table>
          </div>
        )}
      </CardContent>
    </Card>
  );
}
