import { useProfitLossReport, type DateRange } from '@/hooks/useReports';
import { useFinanceReport, useFinanceSeries, taka, type SeriesBy } from '@/hooks/useFinance';
import { Link } from 'react-router-dom';
import PeriodTable from './PeriodTable';
import { periodLabel } from '@/lib/financePeriod';
import { ToggleGroup, ToggleGroupItem } from '@/components/ui/toggle-group';
import { Button } from '@/components/ui/button';
import { AlertTriangle } from 'lucide-react';
import ProfitWaterfall from '@/components/admin/finance/ProfitWaterfall';
import { exportToCsv } from '@/lib/exportCsv';
import { exportToPdf } from '@/lib/exportPdf';
import ReportDateFilter from './ReportDateFilter';
import { Card, CardContent } from '@/components/ui/card';
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from '@/components/ui/table';
import { Skeleton } from '@/components/ui/skeleton';
import { TrendingDown, Wallet, BarChart3, Truck, ShoppingBag, Package, RotateCcw, Megaphone, Download } from 'lucide-react';
import { useState } from 'react';

interface Props {
  dateRange: DateRange;
  onDateChange: (r: DateRange) => void;
}

const StatCard = ({ label, value, icon: Icon, color, hint }: { label: string; value: number; icon: any; color: string; hint?: string }) => (
  <Card>
    <CardContent className="p-4 flex items-center gap-3">
      <div className={`h-10 w-10 rounded-lg flex items-center justify-center ${color}`}>
        <Icon className="h-5 w-5 text-white" />
      </div>
      <div>
        <p className="text-xs text-muted-foreground">{label}</p>
        <p className="text-lg font-bold">{value < 0 ? '−' : ''}৳{Math.round(Math.abs(value)).toLocaleString()}</p>
        {hint && <p className="text-[11px] text-muted-foreground">{hint}</p>}
      </div>
    </CardContent>
  </Card>
);

const ProfitLossTab = ({ dateRange, onDateChange }: Props) => {
  const [search, setSearch] = useState('');
  const [by, setBy] = useState<SeriesBy>('day');
  const { data, isLoading: listLoading } = useProfitLossReport(dateRange);
  const { data: fin, isLoading: finLoading } = useFinanceReport({ startDate: dateRange.from, endDate: dateRange.to });
  const { data: series, isFetching: seriesLoading } = useFinanceSeries({ startDate: dateRange.from, endDate: dateRange.to }, by);
  const isLoading = listLoading || finLoading;

  const exportSeries = () => {
    if (!series) return;
    const rows = [...series.rows.map((r) => ({ ...r, period: periodLabel(r, by) })), { ...series.total, period: 'Total' }];
    exportToCsv(`profit-by-${by}`, rows, [
      { key: 'period', label: by === 'day' ? 'Day' : by === 'week' ? 'Week' : 'Month' }, { key: 'orders_placed', label: 'Orders placed' }, { key: 'delivered', label: 'Delivered' }, { key: 'returned', label: 'Returned' },
      { key: 'revenue', label: 'Revenue' }, { key: 'goods_cost', label: 'Product + packaging cost' }, { key: 'courier', label: 'Courier charge' }, { key: 'cod', label: 'COD fee' }, { key: 'delivery_gap', label: 'Delivery we paid' },
      { key: 'return_loss', label: 'Return loss' }, { key: 'ad_spend', label: 'Ad spend' }, { key: 'expenses', label: 'Expenses' }, { key: 'other_income', label: 'Other income' }, { key: 'net_profit', label: 'Net profit' },
    ]);
  };

  const handleExport = () => {
    if (!fin) return;
    exportToCsv('profit-loss-report', [
      { item: 'Product sales (delivered)', amount: fin.sales },
      { item: 'Delivery paid by customers', amount: fin.customer_shipping },
      { item: 'Product cost', amount: -fin.goods_cost },
      { item: 'Packaging & other cost', amount: -fin.extra_cost },
      { item: 'Courier delivery charge', amount: -fin.courier_charge },
      { item: 'COD fee', amount: -fin.cod_charge },
      { item: 'Profit from delivered orders', amount: fin.order_profit },
      { item: 'Returned parcels', amount: fin.return_loss },
      { item: 'Other income', amount: fin.other_income },
      { item: 'Expenses', amount: -fin.expenses },
      { item: 'Ad spend (Meta)', amount: -fin.ad_spend },
      { item: 'Net profit', amount: fin.net_profit },
    ], [
      { key: 'item', label: 'Item' },
      { key: 'amount', label: 'Amount (৳)' },
    ]);
  };

  if (isLoading) return <div className="space-y-4"><Skeleton className="h-8 w-full" /><Skeleton className="h-40 w-full" /></div>;

  const d = data!;
  const f = fin!;

  return (
    <div className="space-y-4 report-print-area">
      <ReportDateFilter
        dateRange={dateRange}
        onDateChange={onDateChange}
        search={search}
        onSearchChange={setSearch}
        onExport={handleExport}
        onExportPdf={() => exportToPdf('Profit & Loss Report')}
        hideSearch
      />

      <p className="text-xs text-muted-foreground">* Counted on the delivery date ({f.delivered_orders} delivered orders, {f.returned_orders} returned). Confirmed and shipped orders are counted once they are delivered.</p>

      {(f.ad_spend_unconverted > 0 || f.estimated_courier_orders > 0 || f.missing_cost_orders > 0) && (
        <div className="flex gap-2 rounded-lg border border-amber-300 bg-amber-50 p-3 text-xs text-amber-900 dark:border-amber-700 dark:bg-amber-950/30 dark:text-amber-200">
          <AlertTriangle className="mt-0.5 h-4 w-4 shrink-0" />
          <ul className="space-y-0.5">
            {f.ad_spend_unconverted > 0 && <li>Ad spend of {f.ad_spend_unconverted.toLocaleString()} (account currency) is not in the profit: save the dollar rate in <Link className="underline" to="/admin/settings?tab=meta-tracking">Meta Pixel &amp; CAPI settings</Link>.</li>}
            {f.missing_cost_orders > 0 && <li>{f.missing_cost_orders} delivered order{f.missing_cost_orders === 1 ? ' has' : 's have'} no product cost, so profit looks higher than it is.</li>}
            {f.estimated_courier_orders > 0 && <li>{f.estimated_courier_orders} order{f.estimated_courier_orders === 1 ? ' uses' : 's use'} an estimated courier charge (not yet confirmed by Steadfast).</li>}
          </ul>
        </div>
      )}

      <div className="grid grid-cols-2 md:grid-cols-4 gap-3">
        <StatCard label="Delivered sales" value={f.revenue} icon={ShoppingBag} color="bg-blue-500" hint={`${taka(f.customer_shipping)} of it is delivery paid by customers`} />
        <StatCard label="Product + packaging cost" value={f.goods_cost + f.extra_cost} icon={Package} color="bg-orange-500" />
        <StatCard label="Courier + COD fee" value={f.courier_charge + f.cod_charge} icon={Truck} color="bg-cyan-500" hint={`Delivery we paid: ${f.delivery_gap < 0 ? '−' : ''}${taka(Math.abs(f.delivery_gap))}`} />
        <StatCard label="Returned parcels" value={Math.abs(f.return_loss)} icon={RotateCcw} color="bg-amber-500" />
        <StatCard label="Profit from orders" value={f.order_profit} icon={BarChart3} color="bg-emerald-500" />
        <StatCard label="Other Income" value={f.other_income} icon={Wallet} color="bg-purple-500" />
        <StatCard label="Expenses" value={f.expenses} icon={TrendingDown} color="bg-red-500" />
        <StatCard label="Ad spend" value={f.ad_spend} icon={Megaphone} color="bg-indigo-500" />
        <StatCard label="Net Profit" value={f.net_profit} icon={BarChart3} color={f.net_profit >= 0 ? 'bg-emerald-600' : 'bg-red-600'} />
      </div>

      <div className="space-y-2">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <h3 className="text-sm font-semibold">Profit by period</h3>
          <div className="flex items-center gap-2">
            <ToggleGroup type="single" value={by} onValueChange={(v) => v && setBy(v as SeriesBy)} variant="outline" size="sm">
              <ToggleGroupItem value="day" className="text-xs h-8">Daily</ToggleGroupItem>
              <ToggleGroupItem value="week" className="text-xs h-8">Weekly</ToggleGroupItem>
              <ToggleGroupItem value="month" className="text-xs h-8">Monthly</ToggleGroupItem>
            </ToggleGroup>
            <Button size="sm" variant="outline" className="h-8 text-xs gap-1" onClick={exportSeries} disabled={!series}><Download className="h-3.5 w-3.5" />CSV</Button>
          </div>
        </div>
        {series ? <div className={seriesLoading ? 'opacity-60 transition-opacity' : ''}><PeriodTable series={series} by={by} onPick={by === 'day' ? undefined : (from, to) => onDateChange({ from, to })} /></div> : <Skeleton className="h-40 w-full" />}
        <p className="text-xs text-muted-foreground">Delivered orders count on the day they were delivered, returns on the day they came back, ad spend on the day it was spent. Weeks run Saturday to Friday and show whole weeks. {by !== 'day' && 'Click a row to open its dates.'}</p>
      </div>

      <ProfitWaterfall report={f} />

      <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
        <Card>
          <CardContent className="p-4">
            <h3 className="font-semibold text-sm mb-3">Other Income ({d.incomes.length})</h3>
            <Table>
              <TableHeader><TableRow><TableHead>Description</TableHead><TableHead>Category</TableHead><TableHead className="text-right">Amount</TableHead></TableRow></TableHeader>
              <TableBody>
                {d.incomes.length === 0 ? (
                  <TableRow><TableCell colSpan={3} className="text-center text-muted-foreground">No income records</TableCell></TableRow>
                ) : d.incomes.map((i: any, idx: number) => (
                  <TableRow key={idx}>
                    <TableCell className="text-xs">{i.description || '-'}</TableCell>
                    <TableCell className="text-xs">{i.income_categories?.name_en || '-'}</TableCell>
                    <TableCell className="text-xs text-right">৳{Number(i.amount).toLocaleString()}</TableCell>
                  </TableRow>
                ))}
              </TableBody>
            </Table>
          </CardContent>
        </Card>

        <Card>
          <CardContent className="p-4">
            <h3 className="font-semibold text-sm mb-3">Expenses ({d.expenses.length})</h3>
            <Table>
              <TableHeader><TableRow><TableHead>Description</TableHead><TableHead>Category</TableHead><TableHead className="text-right">Amount</TableHead></TableRow></TableHeader>
              <TableBody>
                {d.expenses.length === 0 ? (
                  <TableRow><TableCell colSpan={3} className="text-center text-muted-foreground">No expense records</TableCell></TableRow>
                ) : d.expenses.map((e: any, idx: number) => (
                  <TableRow key={idx}>
                    <TableCell className="text-xs">{e.description || '-'}</TableCell>
                    <TableCell className="text-xs">{e.expense_categories?.name_en || '-'}</TableCell>
                    <TableCell className="text-xs text-right">৳{Number(e.amount).toLocaleString()}</TableCell>
                  </TableRow>
                ))}
              </TableBody>
            </Table>
          </CardContent>
        </Card>
      </div>
    </div>
  );
};

export default ProfitLossTab;
