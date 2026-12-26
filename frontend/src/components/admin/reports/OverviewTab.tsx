import { useMemo, useState } from 'react';
import { Link } from 'react-router-dom';
import { Bar, BarChart, Cell, ReferenceLine, ResponsiveContainer, Tooltip, XAxis, YAxis } from 'recharts';
import { AlertTriangle, ArrowDownRight, ArrowUpRight } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { Card, CardContent } from '@/components/ui/card';
import { Skeleton } from '@/components/ui/skeleton';
import { cn } from '@/lib/utils';
import { endOfMonth, format, startOfMonth, subDays, subMonths } from '@/lib/bdDate';
import { taka, useFinanceReport, useFinanceSeries } from '@/hooks/useFinance';
import { change, margin, needsAttention, periodLabel, previousRange } from '@/lib/financePeriod';

type Preset = 'today' | 'yesterday' | 'week' | 'month' | 'last_month';
const PRESETS: { key: Preset; label: string }[] = [
  { key: 'today', label: 'Today' }, { key: 'yesterday', label: 'Yesterday' }, { key: 'week', label: 'Last 7 days' },
  { key: 'month', label: 'This month' }, { key: 'last_month', label: 'Last month' },
];
const ymd = (d: Date) => format(d, 'yyyy-MM-dd');
function rangeOf(p: Preset): { from: string; to: string } {
  const now = new Date();
  switch (p) {
    case 'today': return { from: ymd(now), to: ymd(now) };
    case 'yesterday': return { from: ymd(subDays(now, 1)), to: ymd(subDays(now, 1)) };
    case 'week': return { from: ymd(subDays(now, 6)), to: ymd(now) };
    case 'last_month': { const m = subMonths(now, 1); return { from: ymd(startOfMonth(m)), to: ymd(endOfMonth(m)) }; }
    default: return { from: ymd(startOfMonth(now)), to: ymd(now) };
  }
}

function Tile({ label, value, before, invert, sub, money = true }: { label: string; value: number; before?: number; invert?: boolean; sub?: string; money?: boolean }) {
  const d = before === undefined ? null : change(value, before);
  const good = d === null ? null : invert ? d <= 0 : d >= 0;
  const text = money ? `${value < 0 ? '−' : ''}${taka(Math.abs(value))}` : value.toLocaleString('en-US');
  return (
    <Card>
      <CardContent className="p-4">
        <p className="text-xs text-muted-foreground">{label}</p>
        <p className={cn('mt-1 text-2xl font-bold tabular-nums', money && value < 0 && 'text-red-600')}>{text}</p>
        <div className="mt-1 flex items-center gap-2 text-xs text-muted-foreground">
          {d !== null && (
            <span className={cn('inline-flex items-center gap-0.5 font-medium', good ? 'text-emerald-600' : 'text-red-600')}>
              {d >= 0 ? <ArrowUpRight className="h-3 w-3" /> : <ArrowDownRight className="h-3 w-3" />}{Math.abs(d)}%
            </span>
          )}
          <span>{d !== null ? 'vs the period before' : sub}</span>
        </div>
      </CardContent>
    </Card>
  );
}

/** The first page of Reports: how the business is doing right now, in a few numbers and one chart. */
export default function OverviewTab() {
  const [preset, setPreset] = useState<Preset>('month');
  const r = useMemo(() => rangeOf(preset), [preset]);
  const prev = useMemo(() => previousRange(r.from, r.to), [r]);
  const { data: f } = useFinanceReport({ startDate: r.from, endDate: r.to });
  const { data: p } = useFinanceReport({ startDate: prev.from, endDate: prev.to });
  const last30 = useMemo(() => ({ startDate: ymd(subDays(new Date(), 29)), endDate: ymd(new Date()) }), []);
  const { data: trend } = useFinanceSeries(last30, 'day');
  const chart = (trend?.rows ?? []).map((x) => ({ day: x.start, label: format(new Date(`${x.start}T00:00:00+06:00`), 'd MMM'), profit: x.net_profit }));
  const perOrder = f && f.delivered_orders > 0 ? Math.round(f.net_profit / f.delivered_orders) : 0;
  const m = f ? margin(f.net_profit, f.revenue) : null;
  const flags = f ? needsAttention(f) : [];

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap gap-1.5">
        {PRESETS.map((x) => <Button key={x.key} size="sm" variant={preset === x.key ? 'default' : 'outline'} className="h-8 text-xs" onClick={() => setPreset(x.key)}>{x.label}</Button>)}
      </div>

      {flags.length > 0 && (
        <div className="flex gap-2 rounded-lg border border-amber-300 bg-amber-50 p-3 text-xs text-amber-900 dark:border-amber-700 dark:bg-amber-950/30 dark:text-amber-200">
          <AlertTriangle className="mt-0.5 h-4 w-4 shrink-0" />
          <ul className="space-y-0.5">{flags.map((x) => <li key={x.text}>{x.text} <Link className="underline" to={x.to}>Fix</Link></li>)}</ul>
        </div>
      )}

      {!f || !p ? <div className="grid grid-cols-2 gap-3 lg:grid-cols-4">{Array.from({ length: 4 }).map((_, i) => <Skeleton key={i} className="h-24" />)}</div> : (
        <>
          <div className="grid grid-cols-2 gap-3 lg:grid-cols-4">
            <Tile label="Revenue (delivered)" value={f.revenue} before={p.revenue} />
            <Tile label="Ad spend" value={f.ad_spend} before={p.ad_spend} invert />
            <Tile label="Net profit" value={f.net_profit} before={p.net_profit} />
            <Tile label="Profit per delivered order" value={perOrder} sub={m === null ? undefined : `${m}% margin`} />
          </div>
          <div className="grid grid-cols-2 gap-3 lg:grid-cols-4">
            <Tile label="Delivered orders" value={f.delivered_orders} before={p.delivered_orders} money={false} />
            <Tile label="Returned parcels" value={f.returned_orders} before={p.returned_orders} money={false} invert />
            <Tile label="Delivery we paid" value={f.delivery_gap} before={p.delivery_gap} invert sub="courier charge − paid by customers" />
            <Tile label="On the way (not counted)" value={f.pipeline_value} sub={`${f.pipeline_orders} confirmed / shipped`} />
          </div>
        </>
      )}

      <Card>
        <CardContent className="p-4">
          <div className="mb-2 flex items-center justify-between">
            <h3 className="text-sm font-semibold">Net profit per day, last 30 days</h3>
            <Link to="/admin/reports?tab=pnl" className="text-xs text-primary underline">Open Profit &amp; Loss</Link>
          </div>
          {!trend ? <Skeleton className="h-48 w-full" /> : (
            <div className="h-52 w-full">
              <ResponsiveContainer>
                <BarChart data={chart} margin={{ top: 4, right: 4, left: 0, bottom: 0 }}>
                  <XAxis dataKey="label" tick={{ fontSize: 10 }} interval={4} tickLine={false} axisLine={false} />
                  <YAxis tick={{ fontSize: 10 }} width={48} tickFormatter={(v) => (Math.abs(v) >= 1000 ? `${Math.round(v / 1000)}k` : String(v))} tickLine={false} axisLine={false} />
                  <Tooltip formatter={(v: number) => [taka(v), 'Net profit']} labelFormatter={(l) => String(l)} />
                  <ReferenceLine y={0} stroke="hsl(var(--border))" />
                  <Bar dataKey="profit" radius={[3, 3, 0, 0]}>
                    {chart.map((c) => <Cell key={c.day} fill={c.profit < 0 ? 'hsl(0, 72%, 51%)' : 'hsl(160, 84%, 39%)'} />)}
                  </Bar>
                </BarChart>
              </ResponsiveContainer>
            </div>
          )}
          <p className="mt-1 text-xs text-muted-foreground">Green = profit, red = loss. Includes ad spend. {trend && trend.rows.length > 0 && `Today (${periodLabel(trend.rows[trend.rows.length - 1], 'day')}) is partial.`}</p>
        </CardContent>
      </Card>
    </div>
  );
}
