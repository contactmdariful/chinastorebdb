import { cn } from '@/lib/utils';
import { taka, type FinanceOrderRow } from '@/hooks/useFinance';

export interface MoneyOrder {
  subtotal: number | null;
  shipping_cost: number | null;
  discount_amount: number | null;
  total: number | null;
  advance_payment_status: string;
  advance_payment_amount: number | null;
}

const ADVANCE: Record<string, { label: string; cls: string }> = {
  pending: { label: 'Advance due', cls: 'text-orange-700 dark:text-orange-400' },
  paid: { label: 'Advance paid', cls: 'text-emerald-700 dark:text-emerald-400' },
  failed: { label: 'Advance failed', cls: 'text-red-600' },
};

function Line({ label, value, minus, className, title }: { label: string; value: string; minus?: boolean; className?: string; title?: string }) {
  return (
    <div className={cn('flex items-baseline justify-between gap-3', className)} title={title}>
      <span className="text-muted-foreground">{label}</span>
      <span className="tabular-nums">{minus ? '−' : ''}{value}</span>
    </div>
  );
}

/**
 * Order list "Money" column: what the customer pays (items, delivery, discount, advance) and — for accounting staff —
 * product cost, courier charge, COD fee and the profit (real once delivered, expected before).
 */
export default function OrderMoneyCell({ order, fin, finLoading, showProfit }: { order: MoneyOrder; fin?: FinanceOrderRow; finLoading?: boolean; showProfit: boolean }) {
  const ship = Number(order.shipping_cost || 0);
  const discount = Number(order.discount_amount || 0);
  const adv = ADVANCE[order.advance_payment_status];
  const profit = fin?.profit;
  return (
    <div className="w-[138px] space-y-0.5 text-xs">
      <div className="text-sm font-semibold tabular-nums">{taka(order.total)}</div>
      <Line label="Items" value={taka(order.subtotal)} />
      <Line label="Delivery" value={ship ? taka(ship) : 'Free'} />
      {discount > 0 && <Line label="Discount" value={taka(discount)} minus />}
      {adv && <Line label={adv.label} value={taka(order.advance_payment_amount)} className={cn('font-medium', adv.cls)} />}
      {showProfit && (
        finLoading && !fin ? <div className="h-12 animate-pulse rounded bg-muted" /> : fin && fin.kind !== 'other' && (
          <div className="mt-1 space-y-0.5 border-t pt-1">
            {fin.kind !== 'returned' && <Line label="Cost" value={taka(fin.goods_cost + fin.extra_cost)} minus />}
            {fin.courier_charge != null && (
              <Line label={fin.courier_charge_known ? 'Courier' : 'Courier*'} value={taka(fin.courier_charge)} minus
                title={fin.courier_charge_known ? undefined : 'Estimated until Steadfast sends the real charge'} />
            )}
            {fin.cod_charge > 0 && <Line label="COD fee" value={taka(fin.cod_charge)} minus />}
            <div className={cn('flex items-baseline justify-between gap-3 font-semibold', (profit ?? 0) < 0 ? 'text-red-600' : 'text-emerald-600')}>
              <span>{fin.kind === 'returned' ? 'Loss' : fin.expected ? 'Exp. profit' : 'Profit'}</span>
              <span className="tabular-nums">{(profit ?? 0) < 0 ? '−' : ''}{taka(Math.abs(profit ?? 0))}</span>
            </div>
          </div>
        )
      )}
    </div>
  );
}

/** Totals for the orders on this page, under the list. */
export function OrdersMoneySummary({ orders, finance, showProfit }: { orders: MoneyOrder[]; finance?: Map<string, FinanceOrderRow>; showProfit: boolean }) {
  if (!orders.length) return null;
  const rows = finance ? [...finance.values()] : [];
  const sum = (list: FinanceOrderRow[], f: (r: FinanceOrderRow) => number) => list.reduce((t, r) => t + f(r), 0);
  const earned = rows.filter((r) => r.kind === 'earned' || r.kind === 'returned');
  const expected = rows.filter((r) => r.kind === 'pipeline');
  const items: { label: string; value: string; tone?: 'good' | 'bad' }[] = [
    { label: 'Orders', value: orders.length.toLocaleString('en-US') },
    { label: 'Order value', value: taka(orders.reduce((t, o) => t + Number(o.total || 0), 0)) },
    { label: 'Delivery paid by customers', value: taka(orders.reduce((t, o) => t + Number(o.shipping_cost || 0), 0)) },
  ];
  if (showProfit && rows.length) {
    const p = sum(earned, (r) => r.profit ?? 0);
    items.push(
      { label: 'Product cost', value: taka(sum(rows.filter((r) => r.kind !== 'other' && r.kind !== 'returned'), (r) => r.goods_cost + r.extra_cost)) },
      { label: 'Courier charge', value: taka(sum(rows, (r) => r.courier_charge ?? 0)) },
      { label: 'COD fee', value: taka(sum(rows, (r) => r.cod_charge)) },
      { label: `Profit · ${earned.length} delivered/returned`, value: taka(p), tone: p < 0 ? 'bad' : 'good' },
      { label: `Expected · ${expected.length} on the way`, value: taka(sum(expected, (r) => r.profit ?? 0)) },
    );
  }
  return (
    <div className="mt-3 rounded-md border bg-muted/40 p-3">
      <p className="mb-2 text-xs font-semibold uppercase tracking-wide text-muted-foreground">Total for the orders on this page</p>
      <dl className="grid grid-cols-2 gap-x-4 gap-y-2 sm:grid-cols-4 xl:grid-cols-8">
        {items.map((i) => (
          <div key={i.label} className="min-w-0">
            <dt className="truncate text-xs text-muted-foreground" title={i.label}>{i.label}</dt>
            <dd className={cn('font-semibold tabular-nums', i.tone === 'good' && 'text-emerald-600', i.tone === 'bad' && 'text-red-600')}>{i.value}</dd>
          </div>
        ))}
      </dl>
    </div>
  );
}
