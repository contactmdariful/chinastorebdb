import { orderPath } from '@/lib/adminPaths';
import { useMemo, useState } from 'react';
import { Link } from 'react-router-dom';
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { Skeleton } from '@/components/ui/skeleton';
import { cn } from '@/lib/utils';
import { taka, type FinanceOrderRow } from '@/hooks/useFinance';

type Filter = 'all' | 'loss' | 'gap' | 'estimated' | 'returned';
const FILTERS: { key: Filter; label: string }[] = [
  { key: 'all', label: 'All' }, { key: 'loss', label: 'Loss' }, { key: 'gap', label: 'Courier over customer' },
  { key: 'estimated', label: 'Charge estimated' }, { key: 'returned', label: 'Returned' },
];

/** Every delivered / returned order in the period with its own profit. */
export default function FinanceOrdersTable({ orders, loading }: { orders?: FinanceOrderRow[]; loading?: boolean }) {
  const [filter, setFilter] = useState<Filter>('all');
  const rows = useMemo(() => (orders ?? []).filter((o) => {
    if (filter === 'loss') return (o.profit ?? 0) < 0;
    if (filter === 'gap') return (o.delivery_gap ?? 0) > 0;
    if (filter === 'estimated') return !o.courier_charge_known;
    if (filter === 'returned') return o.kind === 'returned';
    return true;
  }).sort((a, b) => (a.profit ?? 0) - (b.profit ?? 0)), [orders, filter]);

  return (
    <Card>
      <CardHeader className="gap-2 pb-3 sm:flex-row sm:items-center sm:justify-between sm:space-y-0">
        <CardTitle className="text-base">Profit per order</CardTitle>
        <div className="flex flex-wrap gap-1.5">
          {FILTERS.map((f) => (
            <Button key={f.key} size="sm" variant={filter === f.key ? 'default' : 'outline'} className="h-7 px-2.5 text-xs" onClick={() => setFilter(f.key)}>{f.label}</Button>
          ))}
        </div>
      </CardHeader>
      <CardContent>
        {loading ? <Skeleton className="h-48 w-full" /> : rows.length === 0 ? (
          <p className="py-8 text-center text-sm text-muted-foreground">No orders here.</p>
        ) : (
          <div className="max-h-[480px] overflow-auto rounded border">
            <table className="w-full min-w-[640px] text-xs">
              <thead className="sticky top-0 bg-muted"><tr className="text-left">
                <th className="p-2">Order</th><th className="p-2 text-right">Sale</th><th className="p-2 text-right">Cost</th>
                <th className="p-2 text-right">Courier</th><th className="p-2 text-right">Customer paid</th><th className="p-2 text-right">COD fee</th><th className="p-2 text-right">Profit</th>
              </tr></thead>
              <tbody>
                {rows.map((o) => (
                  <tr key={o.id} className="border-t">
                    <td className="p-2">
                      <Link to={orderPath(o)} className="font-medium text-primary hover:underline">#{o.order_number}</Link>
                      {o.kind === 'returned' && <Badge variant="outline" className="ml-1.5 px-1 py-0 text-[10px]">Returned</Badge>}
                      {o.status === 'partial_delivered' && <Badge variant="outline" className="ml-1.5 px-1 py-0 text-[10px]">Partial</Badge>}
                      {o.missing_cost && <Badge variant="destructive" className="ml-1.5 px-1 py-0 text-[10px]">No cost</Badge>}
                    </td>
                    <td className="p-2 text-right tabular-nums">{taka(o.sales)}</td>
                    <td className="p-2 text-right tabular-nums">{taka(o.goods_cost + o.extra_cost)}</td>
                    <td className="p-2 text-right tabular-nums">
                      {taka(o.courier_charge)}{!o.courier_charge_known && <span className="ml-0.5 text-amber-600" title="Estimated until the real charge arrives">*</span>}
                    </td>
                    <td className="p-2 text-right tabular-nums">{taka(o.customer_shipping)}</td>
                    <td className="p-2 text-right tabular-nums">{taka(o.cod_charge)}</td>
                    <td className={cn('p-2 text-right font-semibold tabular-nums', (o.profit ?? 0) < 0 ? 'text-red-600' : 'text-emerald-600')}>{taka(o.profit)}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
        <p className="mt-2 text-xs text-muted-foreground"><span className="text-amber-600">*</span> estimated courier charge — replaced automatically by the real charge.</p>
      </CardContent>
    </Card>
  );
}
