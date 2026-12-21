import { useMemo, useState } from 'react';
import { useQuery } from '@tanstack/react-query';
import { supabase } from '@/integrations/supabase/client';
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card';
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from '@/components/ui/table';
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@/components/ui/select';
import { bdTodayStart } from '@/lib/bdDate';

const RANGES = [
  { value: '1', label: 'Today' },
  { value: '7', label: 'Last 7 days' },
  { value: '30', label: 'Last 30 days' },
];
const CAP = 5000;

interface Row { user_id: string; action: string; entity_type: string; details: Record<string, unknown> | null }
export interface StaffStats { name: string; confirmed: number; shipped: number; cancelled: number; booked: number; deleted: number; total: number }

/** Counts each staff member's order work from activity_logs (pure, so it is unit-testable). */
export function summarize(rows: Row[]): StaffStats[] {
  const by = new Map<string, StaffStats>();
  for (const r of rows) {
    if (r.entity_type !== 'order') continue;
    const s = by.get(r.user_id) ?? { name: String((r.details as any)?.user_name || 'Unknown'), confirmed: 0, shipped: 0, cancelled: 0, booked: 0, deleted: 0, total: 0 };
    const status = String((r.details as any)?.status ?? '');
    if (r.action === 'status_change') {
      if (status === 'confirmed' || status === 'processing') s.confirmed++;
      else if (status === 'shipped') s.shipped++;
      else if (status === 'cancelled') s.cancelled++;
    } else if (r.action === 'courier_booked') s.booked++;
    else if (r.action === 'delete') s.deleted++;
    else continue;
    s.total++;
    by.set(r.user_id, s);
  }
  return [...by.values()].sort((a, b) => b.total - a.total);
}

export default function StaffPerformance() {
  const [days, setDays] = useState('7');
  const { data: rows = [], isLoading } = useQuery({
    queryKey: ['staff-performance', days],
    staleTime: 60_000,
    queryFn: async (): Promise<Row[]> => {
      const since = new Date(bdTodayStart().getTime() - (Number(days) - 1) * 86_400_000).toISOString();
      const { data, error } = await supabase.from('activity_logs' as any).select('user_id, action, entity_type, details')
        .eq('entity_type', 'order').gte('created_at', since).order('created_at', { ascending: false }).limit(CAP);
      if (error) throw error;
      return (data as any[]) || [];
    },
  });
  const stats = useMemo(() => summarize(rows), [rows]);
  return (
    <Card className="mb-4">
      <CardHeader className="flex-row items-center justify-between space-y-0 pb-2">
        <CardTitle className="text-base">Staff performance (orders)</CardTitle>
        <Select value={days} onValueChange={setDays}>
          <SelectTrigger className="w-[140px]"><SelectValue /></SelectTrigger>
          <SelectContent>{RANGES.map((r) => <SelectItem key={r.value} value={r.value}>{r.label}</SelectItem>)}</SelectContent>
        </Select>
      </CardHeader>
      <CardContent className="overflow-x-auto p-0">
        {isLoading ? <p className="p-4 text-sm text-muted-foreground">Loading…</p> : stats.length === 0 ? (
          <p className="p-4 text-sm text-muted-foreground">No order activity in this period.</p>
        ) : (
          <Table>
            <TableHeader><TableRow>
              <TableHead>Staff</TableHead><TableHead className="text-right">Confirmed</TableHead><TableHead className="text-right">Booked</TableHead>
              <TableHead className="text-right">Shipped</TableHead><TableHead className="text-right">Cancelled</TableHead><TableHead className="text-right">Deleted</TableHead><TableHead className="text-right">Total</TableHead>
            </TableRow></TableHeader>
            <TableBody>
              {stats.map((s) => (
                <TableRow key={s.name}>
                  <TableCell className="font-medium">{s.name}</TableCell>
                  <TableCell className="text-right">{s.confirmed}</TableCell><TableCell className="text-right">{s.booked}</TableCell>
                  <TableCell className="text-right">{s.shipped}</TableCell><TableCell className="text-right">{s.cancelled}</TableCell>
                  <TableCell className="text-right">{s.deleted}</TableCell><TableCell className="text-right font-semibold">{s.total}</TableCell>
                </TableRow>
              ))}
            </TableBody>
          </Table>
        )}
        {rows.length >= CAP && <p className="p-3 text-xs text-muted-foreground">Showing the latest {CAP} actions only.</p>}
      </CardContent>
    </Card>
  );
}
