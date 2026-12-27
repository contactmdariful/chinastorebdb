import { customerNote } from "@/lib/orderNotes";
import { useReturnsReport, type DateRange } from '@/hooks/useReports';
import { exportToCsv } from '@/lib/exportCsv';
import { useCustomerExport } from '@/lib/dataExport';
import { exportToPdf } from '@/lib/exportPdf';
import ReportDateFilter from './ReportDateFilter';
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from '@/components/ui/table';
import { Badge } from '@/components/ui/badge';
import { Skeleton } from '@/components/ui/skeleton';
import { useState } from 'react';
import { format } from '@/lib/bdDate';

interface Props {
  dateRange: DateRange;
  onDateChange: (r: DateRange) => void;
}

const ReturnsReportTab = ({ dateRange, onDateChange }: Props) => {
  const { allowed: canExport, guard } = useCustomerExport();
  const [search, setSearch] = useState('');
  const { data, isLoading } = useReturnsReport(dateRange);

  const filtered = (data ?? []).filter((o: any) =>
    !search || o.order_number?.toLowerCase().includes(search.toLowerCase()) || o.customer_name?.toLowerCase().includes(search.toLowerCase())
  );

  const handleExport = () => {
    exportToCsv('returns-report', filtered.map((o: any) => ({
      order_number: o.order_number,
      date: format(new Date(o.created_at), 'yyyy-MM-dd'),
      customer: o.customer_name,
      phone: o.customer_phone,
      items: (o.order_items || []).map((i: any) => i.product_name).join(', '),
      total: o.total,
      status: o.status,
      notes: customerNote(o.notes) || '-',
    })), [
      { key: 'order_number', label: 'Order #' },
      { key: 'date', label: 'Date' },
      { key: 'customer', label: 'Customer' },
      { key: 'phone', label: 'Phone' },
      { key: 'items', label: 'Items' },
      { key: 'total', label: 'Total' },
      { key: 'status', label: 'Status' },
      { key: 'notes', label: 'Notes' },
    ]);
  };

  if (isLoading) return <div className="space-y-3"><Skeleton className="h-8 w-full" /><Skeleton className="h-60 w-full" /></div>;

  const totalLoss = filtered.reduce((s: number, o: any) => s + Number(o.total || 0), 0);

  return (
    <div className="space-y-4 report-print-area">
      <ReportDateFilter dateRange={dateRange} onDateChange={onDateChange} search={search} onSearchChange={setSearch} exportLocked={!canExport} onExport={() => guard('returns-report', filtered.length, handleExport)} onExportPdf={() => guard('returns-report-pdf', filtered.length, () => exportToPdf('Returns Report'))} />

      <div className="flex gap-4 text-sm">
        <span className="text-muted-foreground">Total Returns/Cancels: <strong className="text-foreground">{filtered.length}</strong></span>
        <span className="text-muted-foreground">Total Value: <strong className="text-destructive">৳{totalLoss.toLocaleString()}</strong></span>
      </div>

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
              <TableRow><TableCell colSpan={6} className="text-center text-muted-foreground py-8">No returns or cancellations</TableCell></TableRow>
            ) : filtered.map((o: any) => (
              <TableRow key={o.id}>
                <TableCell className="text-xs font-medium">{o.order_number}</TableCell>
                <TableCell className="text-xs">{format(new Date(o.created_at), 'dd MMM yyyy')}</TableCell>
                <TableCell className="text-xs">{o.customer_name}</TableCell>
                <TableCell className="text-xs max-w-[200px] truncate">
                  {(o.order_items || []).map((i: any) => i.product_name).join(', ') || '-'}
                </TableCell>
                <TableCell className="text-xs text-right font-medium">৳{Number(o.total).toLocaleString()}</TableCell>
                <TableCell>
                  <Badge variant={o.status === 'returned' ? 'outline' : 'destructive'} className="text-[10px]">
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

export default ReturnsReportTab;
