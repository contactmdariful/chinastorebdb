import { bdDayStartIso, bdDayEndIso } from '@/lib/bdDate';
import { useQuery } from '@tanstack/react-query';
import { supabase } from '@/integrations/supabase/client';
import type { DateRange } from '@/hooks/useReports';
import ReportDateFilter from './ReportDateFilter';
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from '@/components/ui/table';
import { Skeleton } from '@/components/ui/skeleton';
import { courierOutcomes } from '@/lib/profit';
import { exportToCsv } from '@/lib/exportCsv';

interface Props { dateRange: DateRange; onDateChange: (r: DateRange) => void; }

const taka = (n: number) => `৳${Math.round(n).toLocaleString()}`;

const CourierOutcomeTab = ({ dateRange, onDateChange }: Props) => {
  const { data, isLoading } = useQuery({
    queryKey: ['courier-outcomes', dateRange.from, dateRange.to],
    queryFn: async () => {
      let q = supabase.from('orders')
        .select('status,total,shipping_cost,couriers(name),order_items(cost_price,quantity)')
        .eq('is_deleted', false).in('status', ['shipped', 'delivered', 'returned']).limit(5000);
      if (dateRange.from) q = q.gte('created_at', bdDayStartIso(dateRange.from));
      if (dateRange.to) q = q.lte('created_at', bdDayEndIso(dateRange.to));
      const { data, error } = await q;
      if (error) throw error;
      return courierOutcomes((data ?? []).map((o: any) => ({
        status: o.status, total: o.total, shipping_cost: o.shipping_cost,
        courier: o.couriers?.name ?? 'No courier', items: o.order_items ?? [],
      })));
    },
  });

  return (
    <div className="space-y-4">
      <ReportDateFilter hideSearch search="" onSearchChange={() => {}} dateRange={dateRange} onDateChange={onDateChange}
        onExport={() => exportToCsv('courier-outcomes', (data ?? []) as any)} />
      <p className="text-xs text-muted-foreground">
        * Delivered: collected amount minus product cost. Returned: delivery charge counted as a loss. Parcels still with the courier are not counted in profit.
      </p>
      {isLoading ? <Skeleton className="h-40 w-full" /> : (
        <Table>
          <TableHeader>
            <TableRow>
              <TableHead>Courier</TableHead><TableHead>Sent</TableHead><TableHead>Delivered</TableHead>
              <TableHead>Returned</TableHead><TableHead>In transit</TableHead><TableHead>Success rate</TableHead><TableHead>Profit</TableHead>
            </TableRow>
          </TableHeader>
          <TableBody>
            {(data ?? []).map((r) => (
              <TableRow key={r.courier}>
                <TableCell className="font-medium">{r.courier}</TableCell>
                <TableCell>{r.sent}</TableCell><TableCell>{r.delivered}</TableCell>
                <TableCell>{r.returned}</TableCell><TableCell>{r.inTransit}</TableCell>
                <TableCell>{r.deliveryRate}%</TableCell><TableCell>{taka(r.profit)}</TableCell>
              </TableRow>
            ))}
            {data?.length === 0 && (
              <TableRow><TableCell colSpan={7} className="text-center text-muted-foreground">No courier orders in this period</TableCell></TableRow>
            )}
          </TableBody>
        </Table>
      )}
    </div>
  );
};

export default CourierOutcomeTab;
