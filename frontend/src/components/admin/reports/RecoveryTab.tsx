import { Card, CardContent } from '@/components/ui/card';
import { Skeleton } from '@/components/ui/skeleton';
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from '@/components/ui/table';
import type { DateRange } from '@/hooks/useReports';
import { useRecoveryConfig, useRecoveryReport } from '@/hooks/useRecovery';
import { exportToCsv } from '@/lib/exportCsv';
import ReportDateFilter from './ReportDateFilter';

interface Props { dateRange: DateRange; onDateChange: (r: DateRange) => void }
const taka = (n: number) => `৳${Math.round(n).toLocaleString('en-US')}`;
const pct = (a: number, b: number) => (b > 0 ? `${Math.round((a / b) * 100)}%` : '-');
const SKIP: Record<string, string> = { ordered: 'Ordered anyway', blocked: 'Number blocked', risky: 'Poor courier record', cooldown: 'Messaged for another cart', bad_phone: 'Invalid number' };
const STAGE: Record<string, string> = { phone_only: 'Left after typing the phone', name_only: 'Left after the name, before the address', address_filled: 'Filled the address, did not confirm' };
const ZONE: Record<string, string> = { inside_dhaka: 'Inside Dhaka', outside_dhaka: 'Outside Dhaka', unknown: 'Not chosen' };

/** Incomplete checkouts: where they stop, what the recovery messages did, and who came back after one. */
export default function RecoveryTab({ dateRange, onDateChange }: Props) {
  const { data, isLoading, error } = useRecoveryReport(dateRange.from, dateRange.to);
  const { data: cfg } = useRecoveryConfig();
  const stepLabel = (k: string) => cfg?.steps[k]?.label ?? k;
  const sentTotal = data ? Object.values(data.steps).reduce((n, s) => n + s.sent + s.queued, 0) : 0;
  const cameBack = data ? data.came_back.whatsapp.orders + data.came_back.sms.orders : 0;
  const cameValue = data ? data.came_back.whatsapp.value + data.came_back.sms.value : 0;
  return (
    <div className="space-y-4">
      <ReportDateFilter hideSearch search="" onSearchChange={() => {}} dateRange={dateRange} onDateChange={onDateChange}
        onExport={() => data && exportToCsv('recovery', [{ incomplete: data.incomplete.count, recovered: data.incomplete.recovered, recovered_value: data.incomplete.recovered_value, messages_sent: sentTotal, ordered_after_message: cameBack, ordered_after_message_value: cameValue }])} />
      {error && <p className="rounded-md border border-red-300 bg-red-50 p-2 text-sm text-red-700">Could not load: {(error as Error).message}</p>}
      {isLoading || !data ? <Skeleton className="h-48 w-full" /> : (<>
        {cfg && !cfg.enabled && <p className="rounded-md border border-amber-300 bg-amber-50 p-2 text-sm text-amber-900">Recovery messages are switched off (Settings → Recovery Messages). The numbers below are the incomplete checkouts only.</p>}
        <div className="grid gap-3 sm:grid-cols-4">
          <Card><CardContent className="p-3"><p className="text-xs text-muted-foreground">Incomplete checkouts</p><p className="text-xl font-bold">{data.incomplete.count}</p><p className="text-xs text-muted-foreground">{taka(data.incomplete.value)} in carts</p></CardContent></Card>
          <Card><CardContent className="p-3"><p className="text-xs text-muted-foreground">Came back (any way)</p><p className="text-xl font-bold">{data.incomplete.recovered} <span className="text-sm font-normal">({pct(data.incomplete.recovered, data.incomplete.count)})</span></p><p className="text-xs text-muted-foreground">{taka(data.incomplete.recovered_value)}</p></CardContent></Card>
          <Card><CardContent className="p-3"><p className="text-xs text-muted-foreground">Messages sent</p><p className="text-xl font-bold">{sentTotal}</p></CardContent></Card>
          <Card><CardContent className="p-3"><p className="text-xs text-muted-foreground">Ordered after a message</p><p className="text-xl font-bold">{cameBack}</p><p className="text-xs text-muted-foreground">{taka(cameValue)} · counts customers who ordered after a message, not proof the message caused it</p></CardContent></Card>
        </div>
        <div className="grid gap-4 lg:grid-cols-2">
          <div className="overflow-x-auto rounded-md border">
            <Table>
              <TableHeader><TableRow><TableHead>Where they stopped</TableHead><TableHead className="text-right">Checkouts</TableHead><TableHead className="text-right">Share</TableHead></TableRow></TableHeader>
              <TableBody>{Object.entries(data.stages).map(([k, n]) => <TableRow key={k}><TableCell>{STAGE[k] ?? k}</TableCell><TableCell className="text-right">{n}</TableCell><TableCell className="text-right">{pct(n, data.incomplete.count)}</TableCell></TableRow>)}</TableBody>
            </Table>
          </div>
          <div className="overflow-x-auto rounded-md border">
            <Table>
              <TableHeader><TableRow><TableHead>Delivery area</TableHead><TableHead className="text-right">Checkouts</TableHead><TableHead className="text-right">Cart value</TableHead></TableRow></TableHeader>
              <TableBody>{Object.entries(data.zones).length === 0 ? <TableRow><TableCell colSpan={3} className="text-center text-sm text-muted-foreground">No data in this period.</TableCell></TableRow>
                : Object.entries(data.zones).map(([z, v]) => <TableRow key={z}><TableCell>{ZONE[z] ?? z}</TableCell><TableCell className="text-right">{v.count}</TableCell><TableCell className="text-right">{taka(v.value)}</TableCell></TableRow>)}</TableBody>
            </Table>
          </div>
        </div>
        <div className="overflow-x-auto rounded-md border">
          <Table>
            <TableHeader><TableRow><TableHead>Message step</TableHead><TableHead>Channel</TableHead><TableHead className="text-right">Sent</TableHead><TableHead className="text-right">Waiting</TableHead><TableHead className="text-right">Failed</TableHead><TableHead className="text-right">Skipped</TableHead></TableRow></TableHeader>
            <TableBody>
              {Object.keys(data.steps).length === 0 && <TableRow><TableCell colSpan={6} className="text-center text-sm text-muted-foreground">No recovery messages in this period.</TableCell></TableRow>}
              {Object.entries(data.steps).map(([k, s]) => <TableRow key={k}><TableCell className="font-medium">{stepLabel(k)}</TableCell><TableCell>{s.channel === 'sms' ? 'SMS' : 'WhatsApp'}</TableCell>
                <TableCell className="text-right">{s.sent}</TableCell><TableCell className="text-right">{s.queued}</TableCell><TableCell className="text-right">{s.failed}</TableCell><TableCell className="text-right">{s.skipped}</TableCell></TableRow>)}
            </TableBody>
          </Table>
        </div>
        {Object.keys(data.skip_reasons).length > 0 && (
          <p className="text-sm text-muted-foreground">Why some checkouts got no message: {Object.entries(data.skip_reasons).map(([r, n]) => `${SKIP[r] ?? r} (${n})`).join(' · ')}</p>
        )}
      </>)}
    </div>
  );
}
