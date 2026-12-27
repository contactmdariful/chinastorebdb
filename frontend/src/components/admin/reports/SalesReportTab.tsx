import { useSalesReport, type DateRange } from '@/hooks/useReports';
import { exportToCsv } from '@/lib/exportCsv';
import { useCustomerExport } from '@/lib/dataExport';
import { exportToPdf } from '@/lib/exportPdf';
import ReportDateFilter from './ReportDateFilter';
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from '@/components/ui/table';
import { Badge } from '@/components/ui/badge';
import { Skeleton } from '@/components/ui/skeleton';
import { Card, CardContent } from '@/components/ui/card';
import { ChartContainer, ChartTooltip, ChartTooltipContent } from '@/components/ui/chart';
import { LineChart, Line, XAxis, YAxis, CartesianGrid, ResponsiveContainer } from 'recharts';
import { useState, useMemo } from 'react';
import { format } from '@/lib/bdDate';
import { TrendingUp } from 'lucide-react';

interface Props {
  dateRange: DateRange;
  onDateChange: (r: DateRange) => void;
}

const statusColor: Record<string, string> = {
  pending: 'bg-yellow-100 text-yellow-800',
  confirmed: 'bg-blue-100 text-blue-800',
  shipped: 'bg-purple-100 text-purple-800',
  delivered: 'bg-green-100 text-green-800',
  cancelled: 'bg-red-100 text-red-800',
  returned: 'bg-orange-100 text-orange-800',
  partial_delivered: 'bg-amber-100 text-amber-800',
};

const chartConfig = {
  revenue: { label: 'Revenue (৳)', color: 'hsl(var(--primary))' },
};

const SalesReportTab = ({ dateRange, onDateChange }: Props) => {
  const { allowed: canExport, guard } = useCustomerExport();
  const [search, setSearch] = useState('');
  const { data, isLoading } = useSalesReport(dateRange);

  const filtered = (data ?? []).filter((o: any) =>
    !search || o.order_number?.toLowerCase().includes(search.toLowerCase()) ||
    o.customer_name?.toLowerCase().includes(search.toLowerCase()) ||
    o.customer_phone?.includes(search)
  );

  const trendData = useMemo(() => {
    if (!filtered.length) return [];
    const grouped: Record<string, number> = {};
    filtered.forEach((o: any) => {
      const day = format(new Date(o.created_at), 'dd MMM');
      grouped[day] = (grouped[day] || 0) + Number(o.total || 0);
    });
    return Object.entries(grouped).map(([date, revenue]) => ({ date, revenue }));
  }, [filtered]);

  const handleExport = () => {
    exportToCsv('sales-report', filtered.map((o: any) => ({
      order_number: o.order_number,
      date: format(new Date(o.created_at), 'yyyy-MM-dd'),
      customer: o.customer_name,
      phone: o.customer_phone,
      items: (o.order_items || []).length,
      subtotal: o.subtotal,
      shipping: o.shipping_cost,
      discount: o.discount_amount || 0,
      total: o.total,
      status: o.status,
    })), [
      { key: 'order_number', label: 'Order #' },
      { key: 'date', label: 'Date' },
      { key: 'customer', label: 'Customer' },
      { key: 'phone', label: 'Phone' },
      { key: 'items', label: 'Items' },
      { key: 'subtotal', label: 'Subtotal' },
      { key: 'shipping', label: 'Shipping' },
      { key: 'discount', label: 'Discount' },
      { key: 'total', label: 'Total' },
      { key: 'status', label: 'Status' },
    ]);
  };

  if (isLoading) return <div className="space-y-3"><Skeleton className="h-8 w-full" /><Skeleton className="h-60 w-full" /></div>;

  const totalRevenue = filtered.reduce((s: number, o: any) => s + Number(o.total || 0), 0);

  return (
    <div className="space-y-4 report-print-area">
      <ReportDateFilter dateRange={dateRange} onDateChange={onDateChange} search={search} onSearchChange={setSearch} exportLocked={!canExport} onExport={() => guard('sales-report', filtered.length, handleExport)} onExportPdf={() => guard('sales-report-pdf', filtered.length, () => exportToPdf('Sales Report'))} />

      <div className="flex gap-4 text-sm">
        <span className="text-muted-foreground">Total Orders: <strong className="text-foreground">{filtered.length}</strong></span>
        <span className="text-muted-foreground">Total Revenue: <strong className="text-foreground">৳{totalRevenue.toLocaleString()}</strong></span>
      </div>

      {trendData.length > 1 && (
        <Card>
          <CardContent className="p-4">
            <div className="flex items-center gap-2 mb-3">
              <TrendingUp className="h-4 w-4 text-primary" />
              <h3 className="font-semibold text-sm">Sales Trend</h3>
            </div>
            <ChartContainer config={chartConfig} className="h-[250px] w-full">
              <LineChart data={trendData} margin={{ top: 5, right: 10, left: 10, bottom: 5 }}>
                <CartesianGrid strokeDasharray="3 3" className="stroke-muted" />
                <XAxis dataKey="date" tick={{ fontSize: 11 }} className="text-muted-foreground" />
                <YAxis tick={{ fontSize: 11 }} className="text-muted-foreground" tickFormatter={(v) => `৳${(v / 1000).toFixed(0)}k`} />
                <ChartTooltip content={<ChartTooltipContent formatter={(value) => `৳${Number(value).toLocaleString()}`} />} />
                <Line type="monotone" dataKey="revenue" stroke="hsl(var(--primary))" strokeWidth={2} dot={{ r: 3 }} activeDot={{ r: 5 }} />
              </LineChart>
            </ChartContainer>
          </CardContent>
        </Card>
      )}

      <div className="rounded-md border overflow-auto">
        <Table>
          <TableHeader>
            <TableRow>
              <TableHead>Order #</TableHead>
              <TableHead>Date</TableHead>
              <TableHead>Customer</TableHead>
              <TableHead>Items</TableHead>
              <TableHead className="text-right">Total</TableHead>
              <TableHead>Status</TableHead>
            </TableRow>
          </TableHeader>
          <TableBody>
            {filtered.length === 0 ? (
              <TableRow><TableCell colSpan={6} className="text-center text-muted-foreground py-8">No orders found</TableCell></TableRow>
            ) : filtered.map((o: any) => (
              <TableRow key={o.id}>
                <TableCell className="text-xs font-medium">{o.order_number}</TableCell>
                <TableCell className="text-xs">{format(new Date(o.created_at), 'dd MMM yyyy')}</TableCell>
                <TableCell className="text-xs">{o.customer_name}</TableCell>
                <TableCell className="text-xs">{(o.order_items || []).length}</TableCell>
                <TableCell className="text-xs text-right font-medium">৳{Number(o.total).toLocaleString()}</TableCell>
                <TableCell>
                  <Badge variant="secondary" className={`text-[10px] ${statusColor[o.status] || ''}`}>
                    {o.status}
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

export default SalesReportTab;
