import { useState } from 'react';
import { useQuery } from '@tanstack/react-query';
import { supabase } from '@/integrations/supabase/client';
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from '@/components/ui/table';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@/components/ui/select';
import { Dialog, DialogContent, DialogHeader, DialogTitle } from '@/components/ui/dialog';
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card';
import { format } from '@/lib/bdDate';
import { RefreshCw, Search, Eye, Webhook } from 'lucide-react';

// Exclude historical JSON, headers, free-text errors, IPs and unverified order identifiers at the network boundary.
export const SAFE_WEBHOOK_COLUMNS = 'id,courier_code,status_received,status_mapped,processing_result,created_at,processed_at';
const providers = ['pathao', 'steadfast', 'redx', 'carrybee', 'paperfly', 'ecourier'] as const;
const results = ['success', 'error', 'no_change', 'order_not_found'] as const;
const statuses = ['pending', 'confirmed', 'shipped', 'delivered', 'returned', 'cancelled', 'abandoned', 'partial_delivered',
  'Pending', 'Picked', 'In Transit', 'Out for Delivery', 'Delivered', 'Partial Delivery', 'Returned',
  'Return In Transit', 'Returned to Merchant', 'Cancelled', 'Hold', 'Pickup', 'Return',
  'in_review', 'delivered_approval_pending', 'partial_delivered', 'partial_delivered_approval_pending',
  'cancelled_approval_pending', 'hold', 'in_transit', 'unknown', 'unknown_approval_pending',
  // every status word the server's courier rules know
  'pickup-requested', 'assigned-for-pickup', 'pickup-failed', 'at-the-sorting-hub', 'received-at-last-mile-hub', 'assigned-for-delivery', 'on-hold', 'delivery-failed', 'return-id-created', 'exchanged', 'pickup-cancelled', 'paid-return', 'pickup-pending', 'ready-for-delivery', 'delivery-in-progress', 'agent-hold', 'agent-area-change', 'partial-delivery', 'agent-returning', 'created', 'picked', 'on-the-way-to-central-warehouse', 'at-central-warehouse', 'in-transit', 'delivery-on-hold', 'exchange', 'returned-at-sorting', 'returned-to-merchant', 'assigned_for_delivery', 'on_hold', 'partial', 'return', 'return_transit', 'return_to_merchant', 'Initiated', 'Picked Up', 'In Source Branch', 'In Destination Branch', 'On the way to Delivery', 'Delivery Rescheduled', 'Delivery Failed', 'Returned to Origin Branch', 'Order canceled'] as const;
export interface SafeWebhookLog {
  id: string;
  courier: string | null;
  receivedStatus: string | null;
  mappedStatus: string | null;
  result: string | null;
  createdAt: string | null;
  processedAt: string | null;
}
function allowlisted(value: unknown, allowed: readonly string[]): string | null {
  return typeof value === 'string' && allowed.includes(value) ? value : null;
}
export function safeWebhookTimestamp(value: unknown): string | null {
  if (typeof value !== 'string') return null;
  const match = /^(\d{4})-(\d{2})-(\d{2})T\d{2}:\d{2}:\d{2}(?:\.\d{1,6})?(?:Z|[+-]\d{2}:\d{2})$/.exec(value);
  if (!match) return null;
  if (Number(value.slice(11, 13)) > 23 || Number(value.slice(14, 16)) > 59 || Number(value.slice(17, 19)) > 59) return null;
  const year = Number(match[1]), month = Number(match[2]), day = Number(match[3]);
  if (month < 1 || month > 12 || day < 1 || day > new Date(Date.UTC(year, month, 0)).getUTCDate()) return null;
  const time = Date.parse(value);
  return Number.isFinite(time) ? new Date(time).toISOString() : null;
}
export function toSafeWebhookLog(value: unknown): SafeWebhookLog | null {
  if (!value || typeof value !== 'object' || Array.isArray(value)) return null;
  const row = value as Record<string, unknown>;
  if (typeof row.id !== 'string' || !/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(row.id)) return null;
  return {
    id: row.id,
    courier: allowlisted(row.courier_code, providers),
    receivedStatus: allowlisted(row.status_received, statuses),
    mappedStatus: allowlisted(row.status_mapped, ['pending', 'confirmed', 'shipped', 'delivered', 'returned', 'cancelled', 'abandoned', 'partial_delivered']),
    result: allowlisted(row.processing_result, results),
    createdAt: safeWebhookTimestamp(row.created_at),
    processedAt: safeWebhookTimestamp(row.processed_at),
  };
}
export async function fetchSafeWebhookLogs(courierFilter: string, resultFilter: string): Promise<SafeWebhookLog[]> {
  let query = supabase.from('webhook_logs').select(SAFE_WEBHOOK_COLUMNS).order('created_at', { ascending: false }).limit(100);
  if (providers.some(provider => provider === courierFilter)) query = query.eq('courier_code', courierFilter);
  if (results.some(result => result === resultFilter)) query = query.eq('processing_result', resultFilter);
  const { data, error } = await query;
  if (error) throw new Error('Webhook diagnostics could not be loaded');
  return (data ?? []).flatMap(row => { const safe = toSafeWebhookLog(row); return safe ? [safe] : []; });
}
const resultLabels: Record<string, string> = { success: 'Success', error: 'Error', no_change: 'No Change', order_not_found: 'Not Found' };
const providerLabels: Record<string, string> = { pathao: 'Pathao', steadfast: 'Steadfast', redx: 'RedX', carrybee: 'Carrybee', paperfly: 'Paperfly', ecourier: 'eCourier' };
function dateLabel(value: string | null): string { return value ? format(new Date(value), 'MMM d, yyyy HH:mm:ss') : '—'; }
function ResultBadge({ result }: { result: string | null }) {
  return result ? <Badge variant={result === 'error' ? 'destructive' : 'secondary'}>{resultLabels[result]}</Badge> : <>—</>;
}
const WebhookLogsSettings = () => {
  const [searchTerm, setSearchTerm] = useState('');
  const [courierFilter, setCourierFilter] = useState('all');
  const [resultFilter, setResultFilter] = useState('all');
  const [selectedLog, setSelectedLog] = useState<SafeWebhookLog | null>(null);
  const { data: logs, isLoading, isError, refetch } = useQuery({
    // Never reuse the older raw-record query cache.
    queryKey: ['webhook-logs-safe-v1', courierFilter, resultFilter],
    queryFn: () => fetchSafeWebhookLogs(courierFilter, resultFilter),
  });
  const search = searchTerm.toLowerCase();
  const filteredLogs = logs?.filter(log => [log.courier, log.receivedStatus, log.mappedStatus, log.result]
    .some(value => value?.toLowerCase().includes(search)) || !search);
  return <div className="space-y-6">
    <Card>
      <CardHeader className="flex flex-row items-center justify-between gap-3">
        <div><CardTitle className="flex items-center gap-2"><Webhook className="h-5 w-5" />Webhook Logs</CardTitle>
          <CardDescription>Courier status diagnostics</CardDescription></div>
        <Button variant="outline" onClick={() => refetch()}><RefreshCw className="mr-2 h-4 w-4" />Refresh</Button>
      </CardHeader>
      <CardContent className="space-y-6">
        <div className="flex flex-wrap gap-4">
          <div className="relative min-w-0 flex-1 basis-48"><Search className="absolute left-3 top-3 h-4 w-4 text-muted-foreground" />
            <Input aria-label="Search webhook diagnostics" placeholder="Search courier or status" value={searchTerm} onChange={event => setSearchTerm(event.target.value)} className="pl-9" /></div>
          <Select value={courierFilter} onValueChange={setCourierFilter}><SelectTrigger className="w-[150px]"><SelectValue placeholder="Courier" /></SelectTrigger>
            <SelectContent><SelectItem value="all">All Couriers</SelectItem>{providers.map(provider => <SelectItem key={provider} value={provider}>{providerLabels[provider]}</SelectItem>)}</SelectContent></Select>
          <Select value={resultFilter} onValueChange={setResultFilter}><SelectTrigger className="w-[150px]"><SelectValue placeholder="Result" /></SelectTrigger>
            <SelectContent><SelectItem value="all">All Results</SelectItem>{results.map(result => <SelectItem key={result} value={result}>{resultLabels[result]}</SelectItem>)}</SelectContent></Select>
        </div>
        <div className="overflow-x-auto rounded-md border"><Table><TableHeader><TableRow>
          <TableHead>Time</TableHead><TableHead>Courier</TableHead><TableHead>Status Received</TableHead><TableHead>Mapped To</TableHead><TableHead>Result</TableHead><TableHead className="text-right">Details</TableHead>
        </TableRow></TableHeader><TableBody>
          {isLoading || isError || filteredLogs?.length === 0 ? <TableRow><TableCell colSpan={6} className="py-8 text-center">
            {isLoading ? 'Loading logs...' : isError ? 'Webhook diagnostics could not be loaded' : 'No webhook logs found'}
          </TableCell></TableRow> : filteredLogs?.map(log => <TableRow key={log.id}>
            <TableCell className="whitespace-nowrap">{dateLabel(log.createdAt)}</TableCell><TableCell>{log.courier ? providerLabels[log.courier] : '—'}</TableCell>
            <TableCell>{log.receivedStatus ?? '—'}</TableCell><TableCell>{log.mappedStatus ?? '—'}</TableCell><TableCell><ResultBadge result={log.result} /></TableCell>
            <TableCell className="text-right"><Button variant="ghost" size="icon" aria-label="View webhook diagnostics" title="View webhook diagnostics" onClick={() => setSelectedLog(log)}><Eye className="h-4 w-4" /></Button></TableCell>
          </TableRow>)}
        </TableBody></Table></div>
      </CardContent>
    </Card>
    <Dialog open={Boolean(selectedLog)} onOpenChange={open => { if (!open) setSelectedLog(null); }}><DialogContent aria-describedby={undefined} className="max-w-xl"><DialogHeader><DialogTitle>Webhook Log Details</DialogTitle></DialogHeader>
      {selectedLog && <dl className="grid grid-cols-1 gap-4 sm:grid-cols-2">
        <div><dt className="text-sm text-muted-foreground">Courier</dt><dd>{selectedLog.courier ? providerLabels[selectedLog.courier] : '—'}</dd></div>
        <div><dt className="text-sm text-muted-foreground">Result</dt><dd><ResultBadge result={selectedLog.result} /></dd></div>
        <div><dt className="text-sm text-muted-foreground">Received At</dt><dd>{dateLabel(selectedLog.createdAt)}</dd></div>
        <div><dt className="text-sm text-muted-foreground">Processed At</dt><dd>{dateLabel(selectedLog.processedAt)}</dd></div>
        <div><dt className="text-sm text-muted-foreground">Status Received</dt><dd>{selectedLog.receivedStatus ?? '—'}</dd></div>
        <div><dt className="text-sm text-muted-foreground">Mapped To</dt><dd>{selectedLog.mappedStatus ?? '—'}</dd></div>
      </dl>}
    </DialogContent></Dialog>
  </div>;
};
export default WebhookLogsSettings;
