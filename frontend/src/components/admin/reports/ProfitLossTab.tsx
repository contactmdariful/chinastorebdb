import { useProfitLossReport, type DateRange } from '@/hooks/useReports';
import { useFinanceReport } from '@/hooks/useFinance';
import ProfitWaterfall from '@/components/admin/finance/ProfitWaterfall';
import { exportToCsv } from '@/lib/exportCsv';
import { exportToPdf } from '@/lib/exportPdf';
import ReportDateFilter from './ReportDateFilter';
import { Card, CardContent } from '@/components/ui/card';
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from '@/components/ui/table';
import { Skeleton } from '@/components/ui/skeleton';
import { TrendingDown, Wallet, BarChart3, Truck, ShoppingBag, Package, RotateCcw } from 'lucide-react';
import { useState } from 'react';

interface Props {
  dateRange: DateRange;
  onDateChange: (r: DateRange) => void;
}

const StatCard = ({ label, value, icon: Icon, color }: { label: string; value: number; icon: any; color: string }) => (
  <Card>
    <CardContent className="p-4 flex items-center gap-3">
      <div className={`h-10 w-10 rounded-lg flex items-center justify-center ${color}`}>
        <Icon className="h-5 w-5 text-white" />
      </div>
      <div>
        <p className="text-xs text-muted-foreground">{label}</p>
        <p className="text-lg font-bold">৳{Math.round(value).toLocaleString()}</p>
      </div>
    </CardContent>
  </Card>
);

const ProfitLossTab = ({ dateRange, onDateChange }: Props) => {
  const [search, setSearch] = useState('');
  const { data, isLoading: listLoading } = useProfitLossReport(dateRange);
  const { data: fin, isLoading: finLoading } = useFinanceReport({ startDate: dateRange.from, endDate: dateRange.to });
  const isLoading = listLoading || finLoading;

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

      <div className="grid grid-cols-2 md:grid-cols-4 gap-3">
        <StatCard label="Delivered sales" value={f.revenue} icon={ShoppingBag} color="bg-blue-500" />
        <StatCard label="Product + packaging cost" value={f.goods_cost + f.extra_cost} icon={Package} color="bg-orange-500" />
        <StatCard label="Courier + COD fee" value={f.courier_charge + f.cod_charge} icon={Truck} color="bg-cyan-500" />
        <StatCard label="Returned parcels" value={Math.abs(f.return_loss)} icon={RotateCcw} color="bg-amber-500" />
        <StatCard label="Profit from orders" value={f.order_profit} icon={BarChart3} color="bg-emerald-500" />
        <StatCard label="Other Income" value={f.other_income} icon={Wallet} color="bg-purple-500" />
        <StatCard label="Expenses" value={f.expenses} icon={TrendingDown} color="bg-red-500" />
        <StatCard label="Net Profit" value={f.net_profit} icon={BarChart3} color={f.net_profit >= 0 ? 'bg-emerald-600' : 'bg-red-600'} />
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
