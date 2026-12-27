import { useMemo, useState } from 'react';
import { Link } from 'react-router-dom';
import { AlertTriangle, Banknote, PiggyBank, Truck, Package } from 'lucide-react';
import { Bar, BarChart, CartesianGrid, ResponsiveContainer, Tooltip, XAxis, YAxis } from 'recharts';
import AdminLayout from '@/components/admin/AdminLayout';
import AdminPageHeader from '@/components/admin/AdminPageHeader';
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Skeleton } from '@/components/ui/skeleton';
import { cn } from '@/lib/utils';
import { endOfMonth, format, startOfMonth, subDays, subMonths } from '@/lib/bdDate';
import { taka, useFinanceReport, useFinanceTrend, type FinanceRange } from '@/hooks/useFinance';
import ProfitWaterfall from '@/components/admin/finance/ProfitWaterfall';
import FinanceOrdersTable from '@/components/admin/finance/FinanceOrdersTable';
import CourierStatementUpload from '@/components/admin/finance/CourierStatementUpload';
import FinanceSettingsCard from '@/components/admin/finance/FinanceSettingsCard';
import CourierPaymentsCard from '@/components/admin/finance/CourierPaymentsCard';
import AccountantPackCard from '@/components/admin/finance/AccountantPackCard';

const d = (x: Date) => format(x, 'yyyy-MM-dd');
const PRESETS: { key: string; label: string; range: () => FinanceRange }[] = [
  { key: 'today', label: 'Today', range: () => ({ startDate: d(new Date()), endDate: d(new Date()) }) },
  { key: '7d', label: '7 days', range: () => ({ startDate: d(subDays(new Date(), 6)), endDate: d(new Date()) }) },
  { key: 'month', label: 'This month', range: () => ({ startDate: d(startOfMonth(new Date())), endDate: d(endOfMonth(new Date())) }) },
  { key: 'last', label: 'Last month', range: () => { const m = subMonths(new Date(), 1); return { startDate: d(startOfMonth(m)), endDate: d(endOfMonth(m)) }; } },
  { key: '3m', label: '3 months', range: () => ({ startDate: d(startOfMonth(subMonths(new Date(), 2))), endDate: d(endOfMonth(new Date())) }) },
];

function Tile({ label, value, sub, icon: Icon, tone, loading }: { label: string; value: string; sub?: string; icon: typeof Banknote; tone?: 'good' | 'bad'; loading?: boolean }) {
  return (
    <Card>
      <CardContent className="flex items-start gap-3 p-4">
        <div className="rounded-lg bg-muted p-2"><Icon className="h-4 w-4" /></div>
        <div className="min-w-0">
          <p className="text-xs text-muted-foreground">{label}</p>
          {loading ? <Skeleton className="mt-1 h-6 w-20" /> : (
            <p className={cn('text-xl font-bold tabular-nums', tone === 'good' && 'text-emerald-600', tone === 'bad' && 'text-red-600')}>{value}</p>
          )}
          {sub && <p className="truncate text-xs text-muted-foreground">{sub}</p>}
        </div>
      </CardContent>
    </Card>
  );
}

/** Accounting: money is counted when an order is delivered, with the courier's real charge. */
export default function Accounting() {
  const [preset, setPreset] = useState('month');
  const [range, setRange] = useState<FinanceRange>(PRESETS[2].range());
  const { data: r, isLoading } = useFinanceReport(range, { withOrders: true });
  const { data: trend, isLoading: trendLoading } = useFinanceTrend(6);
  const margin = useMemo(() => (r && r.revenue ? (r.net_profit / r.revenue) * 100 : 0), [r]);

  const pick = (key: string) => { const p = PRESETS.find((x) => x.key === key); if (p) { setPreset(key); setRange(p.range()); } };
  const custom = (k: keyof FinanceRange, v: string) => { if (!v) return; setPreset('custom'); setRange((s) => ({ ...s, [k]: v })); };

  return (
    <AdminLayout>
      <AdminPageHeader title="Accounting" description="Profit counted on delivery, with the courier's real charge" />

      <div className="mb-4 flex flex-wrap items-center gap-2">
        {PRESETS.map((p) => (
          <Button key={p.key} size="sm" variant={preset === p.key ? 'default' : 'outline'} className="h-8" onClick={() => pick(p.key)}>{p.label}</Button>
        ))}
        <div className="flex items-center gap-1.5 sm:ml-auto">
          <Input type="date" aria-label="From" className="h-8 w-[140px]" value={range.startDate} onChange={(e) => custom('startDate', e.target.value)} />
          <span className="text-muted-foreground">–</span>
          <Input type="date" aria-label="To" className="h-8 w-[140px]" value={range.endDate} onChange={(e) => custom('endDate', e.target.value)} />
        </div>
      </div>

      {r && (r.estimated_courier_orders > 0 || r.missing_cost_orders > 0) && (
        <div className="mb-4 flex items-start gap-2 rounded-lg border border-amber-300 bg-amber-50 p-3 text-sm text-amber-900 dark:border-amber-800 dark:bg-amber-950 dark:text-amber-200">
          <AlertTriangle className="mt-0.5 h-4 w-4 shrink-0" />
          <p>
            {r.estimated_courier_orders > 0 && <>{r.estimated_courier_orders} order{r.estimated_courier_orders === 1 ? ' uses' : 's use'} an estimated courier charge — the real charge arrives with the next Steadfast payout (read every hour). </>}
            {r.missing_cost_orders > 0 && <>{r.missing_cost_orders} order{r.missing_cost_orders === 1 ? ' has' : 's have'} a product without cost price.</>}
          </p>
        </div>
      )}

      <div className="mb-4 grid grid-cols-2 gap-3 lg:grid-cols-4">
        <Tile label="Delivered sales" icon={Banknote} loading={isLoading} value={taka(r?.revenue)} sub={`${r?.delivered_orders ?? 0} delivered orders`} />
        <Tile label="Net profit" icon={PiggyBank} loading={isLoading} value={taka(r?.net_profit)} tone={(r?.net_profit ?? 0) < 0 ? 'bad' : 'good'} sub={`${margin.toFixed(1)}% of sales`} />
        <Tile label="Courier charge" icon={Truck} loading={isLoading} value={taka(r?.courier_charge)}
          sub={r ? (r.delivery_gap > 0 ? `${taka(r.delivery_gap)} paid by us` : 'Covered by customers') : undefined} />
        <Tile label="On the way (not counted yet)" icon={Package} loading={isLoading} value={taka(r?.pipeline_value)} sub={`${r?.pipeline_orders ?? 0} confirmed / shipped`} />
      </div>

      <div className="mb-4 grid grid-cols-1 gap-4 lg:grid-cols-2">
        <ProfitWaterfall report={r} loading={isLoading} />
        <div className="space-y-4">
          <Card>
            <CardHeader className="pb-2"><CardTitle className="text-base">Net profit by month</CardTitle></CardHeader>
            <CardContent>
              {trendLoading ? <Skeleton className="h-[220px] w-full" /> : (
                <ResponsiveContainer width="100%" height={220}>
                  <BarChart data={trend} margin={{ left: -8, right: 4 }}>
                    <CartesianGrid vertical={false} strokeOpacity={0.3} />
                    <XAxis dataKey="month" tick={{ fontSize: 11 }} tickLine={false} axisLine={false} />
                    <YAxis tick={{ fontSize: 11 }} tickLine={false} axisLine={false} tickFormatter={(v) => `${Math.round(v / 1000)}k`} />
                    <Tooltip formatter={(v: number, name) => [taka(v), name === 'profit' ? 'Net profit' : 'Delivered sales']} cursor={{ fillOpacity: 0.08 }} />
                    <Bar dataKey="profit" name="profit" fill="hsl(var(--primary))" radius={[4, 4, 0, 0]} maxBarSize={36} />
                  </BarChart>
                </ResponsiveContainer>
              )}
            </CardContent>
          </Card>
          <Card>
            <CardHeader className="flex-row items-center justify-between space-y-0 pb-2">
              <CardTitle className="text-base">Expenses</CardTitle>
              <div className="flex gap-3 text-xs"><Link to="/admin/expenses" className="text-primary hover:underline">Expenses</Link><Link to="/admin/income" className="text-primary hover:underline">Income</Link></div>
            </CardHeader>
            <CardContent>
              {isLoading ? <Skeleton className="h-24 w-full" /> : !r?.expenses_by_category.length ? (
                <p className="py-4 text-center text-sm text-muted-foreground">No expenses in this period.</p>
              ) : (
                <ul className="space-y-2 text-sm">
                  {r.expenses_by_category.map((e) => (
                    <li key={e.category}>
                      <div className="flex justify-between"><span>{e.category}</span><span className="tabular-nums">{taka(e.amount)}</span></div>
                      <div className="mt-1 h-1.5 rounded-full bg-muted"><div className="h-1.5 rounded-full bg-primary" style={{ width: `${r.expenses ? Math.max(2, (e.amount / r.expenses) * 100) : 0}%` }} /></div>
                    </li>
                  ))}
                  <li className="flex justify-between border-t pt-2 font-semibold"><span>Total</span><span className="tabular-nums">{taka(r.expenses)}</span></li>
                </ul>
              )}
            </CardContent>
          </Card>
        </div>
      </div>

      <div className="mb-4"><FinanceOrdersTable orders={r?.orders} loading={isLoading} /></div>

      <div className="mb-4"><AccountantPackCard range={range} orders={r?.orders} /></div>

      <div className="mb-4"><CourierPaymentsCard /></div>

      <div className="grid grid-cols-1 gap-4 lg:grid-cols-2">
        <CourierStatementUpload />
        <FinanceSettingsCard />
      </div>
    </AdminLayout>
  );
}
