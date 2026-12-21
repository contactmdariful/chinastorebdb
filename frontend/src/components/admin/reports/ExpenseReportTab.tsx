import { useExpenseReport, type DateRange } from '@/hooks/useReports';
import { exportToCsv } from '@/lib/exportCsv';
import { exportToPdf } from '@/lib/exportPdf';
import ReportDateFilter from './ReportDateFilter';
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from '@/components/ui/table';
import { Badge } from '@/components/ui/badge';
import { Skeleton } from '@/components/ui/skeleton';
import { Card, CardContent } from '@/components/ui/card';
import { ChartContainer, ChartTooltip, ChartTooltipContent } from '@/components/ui/chart';
import { PieChart, Pie, Cell, Legend, ResponsiveContainer } from 'recharts';
import { useState, useMemo } from 'react';
import { format } from '@/lib/bdDate';
import { PieChartIcon } from 'lucide-react';

const PIE_COLORS = [
  'hsl(221, 83%, 53%)', 'hsl(142, 71%, 45%)', 'hsl(38, 92%, 50%)',
  'hsl(0, 84%, 60%)', 'hsl(262, 83%, 58%)', 'hsl(190, 90%, 50%)',
  'hsl(330, 80%, 55%)', 'hsl(45, 93%, 47%)',
];

interface Props {
  dateRange: DateRange;
  onDateChange: (r: DateRange) => void;
}

const ExpenseReportTab = ({ dateRange, onDateChange }: Props) => {
  const [search, setSearch] = useState('');
  const { data, isLoading } = useExpenseReport(dateRange);

  const filtered = (data ?? []).filter((e: any) =>
    !search || e.description?.toLowerCase().includes(search.toLowerCase()) ||
    e.expense_categories?.name_en?.toLowerCase().includes(search.toLowerCase())
  );

  const pieData = useMemo(() => {
    const grouped: Record<string, number> = {};
    filtered.forEach((e: any) => {
      const cat = e.expense_categories?.name_en || 'Uncategorized';
      grouped[cat] = (grouped[cat] || 0) + Number(e.amount || 0);
    });
    return Object.entries(grouped).map(([name, value]) => ({ name, value }));
  }, [filtered]);

  const chartConfig = useMemo(() => {
    const cfg: Record<string, { label: string; color: string }> = {};
    pieData.forEach((d, i) => {
      cfg[d.name] = { label: d.name, color: PIE_COLORS[i % PIE_COLORS.length] };
    });
    return cfg;
  }, [pieData]);

  const handleExport = () => {
    exportToCsv('expense-report', filtered.map((e: any) => ({
      date: e.expense_date,
      category: e.expense_categories?.name_en || '-',
      description: e.description || '-',
      amount: e.amount,
      payment_method: e.payment_method || '-',
      paid: e.is_paid ? 'Yes' : 'No',
    })), [
      { key: 'date', label: 'Date' },
      { key: 'category', label: 'Category' },
      { key: 'description', label: 'Description' },
      { key: 'amount', label: 'Amount (৳)' },
      { key: 'payment_method', label: 'Payment Method' },
      { key: 'paid', label: 'Paid' },
    ]);
  };

  if (isLoading) return <div className="space-y-3"><Skeleton className="h-8 w-full" /><Skeleton className="h-60 w-full" /></div>;

  const totalExpense = filtered.reduce((s: number, e: any) => s + Number(e.amount || 0), 0);

  return (
    <div className="space-y-4 report-print-area">
      <ReportDateFilter dateRange={dateRange} onDateChange={onDateChange} search={search} onSearchChange={setSearch} onExport={handleExport} onExportPdf={() => exportToPdf('Expense Report')} />

      <span className="text-sm text-muted-foreground">Total Expenses: <strong className="text-foreground">৳{totalExpense.toLocaleString()}</strong> ({filtered.length} records)</span>

      {pieData.length > 0 && (
        <Card>
          <CardContent className="p-4">
            <div className="flex items-center gap-2 mb-3">
              <PieChartIcon className="h-4 w-4 text-primary" />
              <h3 className="font-semibold text-sm">Expenses by Category</h3>
            </div>
            <ChartContainer config={chartConfig} className="h-[280px] w-full">
              <PieChart>
                <Pie
                  data={pieData}
                  cx="50%"
                  cy="50%"
                  innerRadius={60}
                  outerRadius={100}
                  paddingAngle={2}
                  dataKey="value"
                  nameKey="name"
                  label={({ name, percent }) => `${name} ${(percent * 100).toFixed(0)}%`}
                  labelLine={{ strokeWidth: 1 }}
                >
                  {pieData.map((_, i) => (
                    <Cell key={i} fill={PIE_COLORS[i % PIE_COLORS.length]} />
                  ))}
                </Pie>
                <ChartTooltip content={<ChartTooltipContent formatter={(value) => `৳${Number(value).toLocaleString()}`} />} />
                <Legend wrapperStyle={{ fontSize: 12 }} />
              </PieChart>
            </ChartContainer>
          </CardContent>
        </Card>
      )}

      <div className="rounded-md border overflow-auto">
        <Table>
          <TableHeader>
            <TableRow>
              <TableHead>Date</TableHead>
              <TableHead>Category</TableHead>
              <TableHead>Description</TableHead>
              <TableHead className="text-right">Amount</TableHead>
              <TableHead>Method</TableHead>
              <TableHead>Paid</TableHead>
            </TableRow>
          </TableHeader>
          <TableBody>
            {filtered.length === 0 ? (
              <TableRow><TableCell colSpan={6} className="text-center text-muted-foreground py-8">No expenses found</TableCell></TableRow>
            ) : filtered.map((e: any) => (
              <TableRow key={e.id}>
                <TableCell className="text-xs">{format(new Date(e.expense_date), 'dd MMM yyyy')}</TableCell>
                <TableCell className="text-xs">{e.expense_categories?.name_en || '-'}</TableCell>
                <TableCell className="text-xs max-w-[200px] truncate">{e.description || '-'}</TableCell>
                <TableCell className="text-xs text-right font-medium">৳{Number(e.amount).toLocaleString()}</TableCell>
                <TableCell className="text-xs">{e.payment_method || '-'}</TableCell>
                <TableCell>
                  <Badge variant={e.is_paid ? 'secondary' : 'outline'} className="text-[10px]">
                    {e.is_paid ? 'Paid' : 'Unpaid'}
                  </Badge>
                </TableCell>
              </TableRow>
            ))}
          </TableBody>
        </Table>
      </div>
    </div>
  );
};

export default ExpenseReportTab;
