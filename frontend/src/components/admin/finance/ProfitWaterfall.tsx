import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card';
import { Skeleton } from '@/components/ui/skeleton';
import { cn } from '@/lib/utils';
import { taka, type FinanceReport } from '@/hooks/useFinance';

type Line = { label: string; hint?: string; value: number; sign: '+' | '−' | '='; strong?: boolean };

/** How the period's net profit is built, line by line (delivered orders only). */
export default function ProfitWaterfall({ report, loading }: { report?: FinanceReport; loading?: boolean }) {
  const r = report;
  const lines: Line[] = r ? [
    { label: 'Product sales', hint: `${r.delivered_orders} delivered order${r.delivered_orders === 1 ? '' : 's'}`, value: r.sales, sign: '+' },
    { label: 'Delivery charge paid by customers', value: r.customer_shipping, sign: '+' },
    { label: 'Product cost', value: r.goods_cost, sign: '−' },
    { label: 'Packaging & other cost', value: r.extra_cost, sign: '−' },
    { label: 'Courier delivery charge', hint: r.delivery_gap > 0 ? `${taka(r.delivery_gap)} more than customers paid` : undefined, value: r.courier_charge, sign: '−' },
    { label: `COD fee (${r.config.cod_fee_percent}%)`, value: r.cod_charge, sign: '−' },
    { label: 'Profit from delivered orders', value: r.order_profit, sign: '=', strong: true },
    { label: 'Returned parcels', hint: `${r.returned_orders} returned — courier charge + packaging lost`, value: -r.return_loss, sign: '−' },
    { label: 'Other income', value: r.other_income, sign: '+' },
    { label: 'Expenses', value: r.expenses, sign: '−' },
    { label: 'Ad spend (Meta)', hint: r.ad_spend_unconverted > 0 ? 'Some spend is not counted: save the dollar rate in Meta Pixel & CAPI settings' : undefined, value: r.ad_spend, sign: '−' },
    { label: 'Net profit', value: r.net_profit, sign: '=', strong: true },
  ] : [];

  return (
    <Card>
      <CardHeader className="pb-2"><CardTitle className="text-base">How the profit is counted</CardTitle></CardHeader>
      <CardContent>
        {loading || !r ? <Skeleton className="h-72 w-full" /> : (
          <dl className="divide-y text-sm">
            {lines.map((l) => (
              <div key={l.label} className={cn('flex items-start justify-between gap-3 py-2', l.strong && 'font-semibold')}>
                <dt className="min-w-0">
                  <span>{l.label}</span>
                  {l.hint && <span className="block text-xs font-normal text-muted-foreground">{l.hint}</span>}
                </dt>
                <dd className={cn('shrink-0 tabular-nums', l.sign === '=' && (l.value < 0 ? 'text-red-600' : 'text-emerald-600'))}>
                  {l.sign === '=' ? '' : `${l.sign} `}{taka(Math.abs(l.value))}{l.sign === '=' && l.value < 0 ? ' loss' : ''}
                </dd>
              </div>
            ))}
          </dl>
        )}
      </CardContent>
    </Card>
  );
}
