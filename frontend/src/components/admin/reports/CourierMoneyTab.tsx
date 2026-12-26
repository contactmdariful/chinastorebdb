import type { DateRange } from '@/hooks/useReports';
import { taka, useFinanceBreakdown } from '@/hooks/useFinance';
import { exportToPdf } from '@/lib/exportPdf';
import { exportToCsv } from '@/lib/exportCsv';
import CourierPaymentsCard from '@/components/admin/finance/CourierPaymentsCard';
import ReportDateFilter from './ReportDateFilter';
import { Card, CardContent } from '@/components/ui/card';
import { Skeleton } from '@/components/ui/skeleton';
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from '@/components/ui/table';

const Tile = ({ label, value, sub }: { label: string; value: string; sub?: string }) => (
  <Card><CardContent className="p-4"><p className="text-xs text-muted-foreground">{label}</p><p className="mt-1 text-xl font-bold tabular-nums">{value}</p>{sub && <p className="mt-0.5 text-[11px] text-muted-foreground">{sub}</p>}</CardContent></Card>
);
const ZONE = { inside_dhaka: 'Inside Dhaka', outside_dhaka: 'Outside Dhaka' } as const;

/** Courier money: what delivery cost us by zone, and cash flow (cash collected for us vs what Steadfast has paid out). */
export default function CourierMoneyTab({ dateRange, onDateChange }: { dateRange: DateRange; onDateChange: (r: DateRange) => void }) {
  const { data, isLoading } = useFinanceBreakdown('courier', { startDate: dateRange.from, endDate: dateRange.to });

  return (
    <div className="space-y-4 report-print-area">
      <ReportDateFilter dateRange={dateRange} onDateChange={onDateChange} search="" onSearchChange={() => {}} hideSearch onExportPdf={() => exportToPdf('Courier and cash flow')}
        onExport={() => data && exportToCsv('courier-by-zone', data.zones.map((z) => ({ ...z, zone: ZONE[z.zone] })), [
          { key: 'zone', label: 'Zone' }, { key: 'delivered', label: 'Delivered' }, { key: 'returned', label: 'Returned' }, { key: 'success_rate', label: 'Success %' },
          { key: 'avg_charge', label: 'Average charge' }, { key: 'courier_charge', label: 'Courier charges' }, { key: 'cod_charge', label: 'COD fee' }, { key: 'customer_paid', label: 'Paid by customers' }, { key: 'estimated', label: 'Estimated charges' },
        ])} />
      {isLoading || !data ? <Skeleton className="h-64 w-full" /> : (
        <>
          <div className="grid grid-cols-2 gap-3 lg:grid-cols-3">
            <Tile label="Cash collected by courier" value={taka(data.cash_collected)} sub="for parcels delivered in these dates" />
            <Tile label="Courier charge + COD fee" value={taka(data.courier_charges + data.cod_charges)} sub={`${taka(data.courier_charges)} delivery + ${taka(data.cod_charges)} COD`} />
            <Tile label="Received from Steadfast" value={taka(data.received)} sub={`${data.payouts} payout${data.payouts === 1 ? '' : 's'} paid in these dates`} />
            <Tile label="Waiting to receive" value={data.waiting === null ? 'Not read yet' : taka(data.waiting)} sub={data.waiting === null ? 'Sync payouts below' : 'delivered up to the end date, not yet paid out'} />
            <Tile label="On the way" value={taka(data.in_transit_value)} sub="confirmed + shipped orders now (not counted as money yet)" />
          </div>

          <div className="overflow-x-auto rounded-lg border">
            <Table>
              <TableHeader><TableRow>
                <TableHead>Zone</TableHead>{['Delivered', 'Returned', 'Success', 'Avg charge', 'Courier charges', 'COD fee', 'Paid by customers'].map((h) => <TableHead key={h} className="whitespace-nowrap text-right">{h}</TableHead>)}
              </TableRow></TableHeader>
              <TableBody>
                {data.zones.map((z) => (
                  <TableRow key={z.zone}>
                    <TableCell className="font-medium">{ZONE[z.zone]}{z.estimated > 0 && <span className="ml-1.5 text-[11px] font-normal text-amber-600">{z.estimated} estimated</span>}</TableCell>
                    <TableCell className="text-right tabular-nums">{z.delivered}</TableCell><TableCell className="text-right tabular-nums">{z.returned}</TableCell>
                    <TableCell className="text-right tabular-nums">{z.success_rate === null ? '–' : `${z.success_rate}%`}</TableCell>
                    <TableCell className="text-right tabular-nums">{taka(z.avg_charge)}</TableCell><TableCell className="text-right tabular-nums">{taka(z.courier_charge)}</TableCell>
                    <TableCell className="text-right tabular-nums">{taka(z.cod_charge)}</TableCell><TableCell className="text-right tabular-nums">{taka(z.customer_paid)}</TableCell>
                  </TableRow>
                ))}
              </TableBody>
            </Table>
          </div>
          <p className="text-xs text-muted-foreground">Courier charges include the charge for returned parcels. "Waiting" is the cash Steadfast collected for delivered parcels, minus its charges, minus what it has already paid out. It is only as good as the payouts read from Steadfast.</p>
        </>
      )}
      <CourierPaymentsCard />
    </div>
  );
}
