import { useQuery } from '@tanstack/react-query';
import { supabase } from '@/integrations/supabase/client';
import { bdDayStartIso, bdDayEndIso } from '@/lib/bdDate';
import type { DateRange } from '@/hooks/useReports';
import ReportDateFilter from './ReportDateFilter';
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from '@/components/ui/table';
import { Skeleton } from '@/components/ui/skeleton';
import { Card, CardContent } from '@/components/ui/card';
import { exportToCsv } from '@/lib/exportCsv';
import { CHANNEL_LABEL } from '@/lib/orderSource';
import { cancelReasonLabel } from '@/components/admin/orders/CancelReasonDialog';
import { cancelReasonRows, type CancelledOrder } from '@/lib/cancelReasons';

interface Props { dateRange: DateRange; onDateChange: (r: DateRange) => void }

const taka = (n: number) => `৳${Math.round(n).toLocaleString('en-US')}`;

/** Why orders are cancelled: counts per reason so the top ones can be worked on (the order date picks the orders). */
const CancelReasonsTab = ({ dateRange, onDateChange }: Props) => {
  const { data, isLoading, error } = useQuery({
    queryKey: ['cancel-reasons', dateRange.from, dateRange.to],
    queryFn: async () => {
      const rows: CancelledOrder[] = [];
      for (let from = 0; ; from += 1000) {
        let q = supabase.from('orders').select('cancel_reason,cancel_note,total,src_channel,created_at')
          .eq('is_deleted', false).eq('status', 'cancelled').order('created_at', { ascending: false }).range(from, from + 999);
        if (dateRange.from) q = q.gte('created_at', bdDayStartIso(dateRange.from));
        if (dateRange.to) q = q.lte('created_at', bdDayEndIso(dateRange.to));
        const { data: page, error: e } = await q;
        if (e) throw e;
        rows.push(...((page ?? []) as unknown as CancelledOrder[]));
        if (!page || page.length < 1000) return rows;
      }
    },
  });
  const { rows, total, lost } = cancelReasonRows(data ?? []);
  const top = rows.filter((r) => r.reason !== 'none').slice(0, 2);
  const labelOf = (r: string) => (r === 'none' ? 'No reason recorded (older cancellations)' : cancelReasonLabel(r) ?? r);

  return (
    <div className="space-y-4">
      <ReportDateFilter hideSearch search="" onSearchChange={() => {}} dateRange={dateRange} onDateChange={onDateChange}
        onExport={() => exportToCsv('cancel-reasons', rows.map((r) => ({ reason: labelOf(r.reason), orders: r.orders, share_percent: r.share, order_value: r.value, from_facebook_ads: r.fromAds })))} />
      {error && <p className="rounded-md border border-red-300 bg-red-50 p-2 text-sm text-red-700">Could not load: {(error as Error).message}</p>}
      <div className="grid gap-3 sm:grid-cols-3">
        <Card><CardContent className="p-3"><p className="text-xs text-muted-foreground">Cancelled orders</p><p className="text-xl font-bold">{total}</p></CardContent></Card>
        <Card><CardContent className="p-3"><p className="text-xs text-muted-foreground">Order value cancelled</p><p className="text-xl font-bold">{taka(lost)}</p></CardContent></Card>
        <Card><CardContent className="p-3"><p className="text-xs text-muted-foreground">Top 2 reasons</p>
          <p className="text-sm font-semibold">{top.length ? top.map((r) => `${labelOf(r.reason)} (${r.share}%)`).join(' · ') : '-'}</p></CardContent></Card>
      </div>
      {isLoading ? <Skeleton className="h-40 w-full" /> : (
        <div className="overflow-x-auto rounded-md border">
          <Table>
            <TableHeader><TableRow><TableHead>Reason</TableHead><TableHead className="text-right">Orders</TableHead><TableHead className="text-right">Share</TableHead><TableHead className="text-right">Order value</TableHead><TableHead className="text-right">From {CHANNEL_LABEL.facebook_ad}s</TableHead></TableRow></TableHeader>
            <TableBody>
              {rows.length === 0 && <TableRow><TableCell colSpan={5} className="text-center text-sm text-muted-foreground">No cancelled orders in this period.</TableCell></TableRow>}
              {rows.map((r) => (
                <TableRow key={r.reason}>
                  <TableCell className="font-medium">{labelOf(r.reason)}{r.notes.length > 0 && <p className="mt-0.5 text-xs font-normal text-muted-foreground">{r.notes.slice(0, 3).map((n) => `“${n}”`).join('  ')}</p>}</TableCell>
                  <TableCell className="text-right">{r.orders}</TableCell>
                  <TableCell className="text-right">{r.share}%</TableCell>
                  <TableCell className="text-right">{taka(r.value)}</TableCell>
                  <TableCell className="text-right">{r.fromAds}</TableCell>
                </TableRow>
              ))}
            </TableBody>
          </Table>
        </div>
      )}
    </div>
  );
};

export default CancelReasonsTab;
