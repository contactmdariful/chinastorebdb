import { useCustomerReport, type DateRange } from '@/hooks/useReports';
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

const CustomerReportTab = ({ dateRange, onDateChange }: Props) => {
  const { allowed: canExport, guard } = useCustomerExport();
  const [search, setSearch] = useState('');
  const { data, isLoading } = useCustomerReport(dateRange);

  const filtered = (data ?? []).filter((c: any) =>
    !search || c.name?.toLowerCase().includes(search.toLowerCase()) || c.phone?.includes(search)
  );

  const handleExport = () => {
    exportToCsv('customer-report', filtered.map((c: any) => ({
      name: c.name,
      phone: c.phone,
      email: c.email || '-',
      total_orders: c.total_orders,
      successful: c.successful_orders,
      cancelled: c.cancelled_orders,
      risk_score: c.risk_score,
      joined: format(new Date(c.created_at), 'yyyy-MM-dd'),
    })), [
      { key: 'name', label: 'Name' },
      { key: 'phone', label: 'Phone' },
      { key: 'email', label: 'Email' },
      { key: 'total_orders', label: 'Total Orders' },
      { key: 'successful', label: 'Successful' },
      { key: 'cancelled', label: 'Cancelled' },
      { key: 'risk_score', label: 'Risk Score' },
      { key: 'joined', label: 'Joined' },
    ]);
  };

  if (isLoading) return <div className="space-y-3"><Skeleton className="h-8 w-full" /><Skeleton className="h-60 w-full" /></div>;

  return (
    <div className="space-y-4 report-print-area">
      <ReportDateFilter dateRange={dateRange} onDateChange={onDateChange} search={search} onSearchChange={setSearch} exportLocked={!canExport} onExport={() => guard('customer-report', filtered.length, handleExport)} onExportPdf={() => guard('customer-report-pdf', filtered.length, () => exportToPdf('Customer Report'))} />

      <span className="text-sm text-muted-foreground">Total Customers: <strong className="text-foreground">{filtered.length}</strong></span>

      <div className="rounded-md border overflow-auto">
        <Table>
          <TableHeader>
            <TableRow>
              <TableHead>Name</TableHead>
              <TableHead>Phone</TableHead>
              <TableHead className="text-right">Orders</TableHead>
              <TableHead className="text-right">Successful</TableHead>
              <TableHead className="text-right">Cancelled</TableHead>
              <TableHead>Risk</TableHead>
              <TableHead>Joined</TableHead>
            </TableRow>
          </TableHeader>
          <TableBody>
            {filtered.length === 0 ? (
              <TableRow><TableCell colSpan={7} className="text-center text-muted-foreground py-8">No customers found</TableCell></TableRow>
            ) : filtered.map((c: any) => (
              <TableRow key={c.id}>
                <TableCell className="text-xs font-medium">{c.name}</TableCell>
                <TableCell className="text-xs">{c.phone}</TableCell>
                <TableCell className="text-xs text-right">{c.total_orders}</TableCell>
                <TableCell className="text-xs text-right">{c.successful_orders}</TableCell>
                <TableCell className="text-xs text-right">{c.cancelled_orders}</TableCell>
                <TableCell>
                  <Badge variant={c.risk_score > 50 ? 'destructive' : 'secondary'} className="text-[10px]">
                    {c.risk_score}
                  </Badge>
                </TableCell>
                <TableCell className="text-xs">{format(new Date(c.created_at), 'dd MMM yyyy')}</TableCell>
              </TableRow>
            ))}
          </TableBody>
        </Table>
      </div>
    </div>
  );
};

export default CustomerReportTab;
