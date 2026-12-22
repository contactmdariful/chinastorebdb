import { useState } from 'react';
import { useInfiniteQuery, useQuery, useQueryClient } from '@tanstack/react-query';
import { format } from '@/lib/bdDate';
import { AlertTriangle, MapPin, PackageCheck, RefreshCw, Truck } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { Badge } from '@/components/ui/badge';
import { Textarea } from '@/components/ui/textarea';
import { Input } from '@/components/ui/input';
import { useToast } from '@/hooks/use-toast';
import RiderAssignmentTimeline from './RiderAssignmentTimeline';
import AssignedRiderDetails from './AssignedRiderDetails';
import {
  acknowledgeCodChange, canConfirmReturn, codDiscrepancy, confirmReturnReceived, fetchCodBreakdown, linkAdditionalParcel, notAvailable, opsTable,
  refreshTracking, SOURCE_LABELS, sortTimeline, stageLabel, type CodChange, type Parcel, type TrackingEvent,
} from '@/lib/courierOps';

const when = (v: string | null | undefined) => (v ? format(new Date(v), 'dd MMM yyyy, h:mm a') : 'Not available');
const money = (v: number | null | undefined) => (typeof v === 'number' ? `৳${Number(v).toLocaleString()}` : 'Not available');

interface Props { orderId: string; orderTotal: number; orderStatus: string }

/** Shipment, tracking timeline, rider, parcels, COD history and return receipt in one place. */
export default function CourierOperationsPanel({ orderId, orderTotal, orderStatus }: Props) {
  const qc = useQueryClient();
  const { toast } = useToast();
  const key = ['courier-ops', orderId];
  const parcelQuery = useQuery({
    queryKey: [...key, 'parcels'],
    queryFn: async () => {
      const p = await opsTable('courier_parcels').select('*').eq('order_id', orderId).order('is_primary', { ascending: false });
      if (p.error) throw new Error('Could not load assigned rider details');
      return (p.data ?? []) as Parcel[];
    },
  });
  const detailsQuery = useQuery({
    queryKey: [...key, 'tracking-cod'],
    queryFn: async () => {
      const [e, c, b] = await Promise.all([
        opsTable('courier_tracking_events').select('*').eq('order_id', orderId).order('received_at', { ascending: false }).limit(200),
        opsTable('courier_cod_changes').select('*').eq('order_id', orderId).order('recorded_at', { ascending: false }),
        fetchCodBreakdown(orderId).catch(() => null),
      ]);
      if (e.error || c.error) throw new Error('Could not load courier tracking');
      return { events: (e.data ?? []) as unknown as TrackingEvent[], cod: (c.data ?? []) as unknown as CodChange[], breakdown: b };
    },
  });
  const [busy, setBusy] = useState<string | null>(null);
  const [receiptNote, setReceiptNote] = useState<Record<string, string>>({});
  const [link, setLink] = useState({ cn: '', tracking: '', cod: '', note: '' });
  const riderHistory = useInfiniteQuery({
    queryKey: [...key, 'rider-history'],
    initialPageParam: null as { received_at: string; id: string } | null,
    queryFn: async ({ pageParam }) => {
      // Keyset pagination preserves older assignments without loading unbounded order history.
      const riderFilter = 'or(rider_name.not.is.null,rider_phone.not.is.null,rider_note.not.is.null,rider_assignment_changed.eq.true)';
      const cursorFilter = pageParam
        ? `,or(received_at.lt.${pageParam.received_at},and(received_at.eq.${pageParam.received_at},id.lt.${pageParam.id}))` : '';
      const response = await opsTable('courier_tracking_events').select('*').eq('order_id', orderId)
        .or(`and(${riderFilter}${cursorFilter})`)
        .order('received_at', { ascending: false }).order('id', { ascending: false }).limit(100);
      if (response.error) throw new Error('Could not load rider assignment history');
      return (response.data ?? []) as TrackingEvent[];
    },
    getNextPageParam: (lastPage) => {
      const last = lastPage.at(-1);
      return lastPage.length === 100 && last ? { received_at: last.received_at, id: last.id } : undefined;
    },
  });
  const riderEvents = riderHistory.data?.pages.flat() ?? [];

  const run = async (id: string, fn: () => Promise<unknown>, ok: string) => {
    setBusy(id);
    try { await fn(); toast({ title: ok }); await qc.invalidateQueries({ queryKey: key }); await qc.invalidateQueries({ queryKey: ['order', orderId] }); }
    catch (err) { toast({ title: 'Action failed', description: err instanceof Error ? err.message : 'Please try again', variant: 'destructive' }); }
    finally { setBusy(null); }
  };

  if (parcelQuery.isLoading) return <div className="rounded-lg border p-4 text-sm text-muted-foreground">Loading assigned rider details…</div>;
  if (parcelQuery.isError && !parcelQuery.data) return <section role="alert" className="space-y-2 border p-4 text-sm">
    <p>Assigned rider details could not be loaded.</p>
    <Button variant="outline" size="sm" onClick={() => parcelQuery.refetch()}>Retry rider details</Button>
  </section>;
  const parcels = parcelQuery.data ?? [];
  const events = sortTimeline(detailsQuery.data?.events ?? []);
  const cod = detailsQuery.data?.cod ?? [];
  const breakdown = detailsQuery.data?.breakdown ?? null;
  const expectedCod = breakdown?.valid && typeof breakdown.courier_cod === 'number' ? Number(breakdown.courier_cod) : null;
  const diff = expectedCod === null ? null : codDiscrepancy(expectedCod, parcels);
  const openCod = cod.filter((c) => c.needs_review && !c.acknowledged_at);
  const lastSync = parcels.map((p) => p.last_synced_at).filter(Boolean).sort().pop() ?? null;

  return (
    <section className="space-y-4 rounded-lg border bg-card p-4" aria-label="Courier operations">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <h3 className="flex items-center gap-2 font-semibold"><Truck className="h-4 w-4" /> Shipment & tracking</h3>
        <div className="flex items-center gap-2 text-xs text-muted-foreground">
          <span>Last sync: {when(lastSync)}</span>
          <Button size="sm" variant="outline" disabled={!!busy || parcels.length === 0} onClick={() => run('sync', () => refreshTracking(orderId), 'Tracking refreshed')}>
            <RefreshCw className="mr-1 h-3.5 w-3.5" /> Refresh tracking
          </Button>
        </div>
      </div>
      <p className="text-xs text-muted-foreground">Event history reported by the courier. This is not live GPS location.</p>
      {parcelQuery.isError && <p role="alert" className="text-sm text-destructive">Rider refresh failed. Previously saved details are shown.</p>}
      {detailsQuery.isError && <div role="alert" className="space-y-2 text-sm">
        <p>Tracking and COD details could not be loaded. Assigned rider details are shown separately.</p>
        <Button variant="outline" size="sm" onClick={() => detailsQuery.refetch()}>Retry tracking details</Button>
      </div>}

      <dl className="grid grid-cols-3 gap-2 rounded-md bg-muted/50 p-3 text-sm" aria-label="Courier COD">
        <div><dt className="text-xs text-muted-foreground">Order Total</dt><dd className="font-medium">{money(breakdown?.order_total ?? orderTotal)}</dd></div>
        <div><dt className="text-xs text-muted-foreground">Advance Paid</dt><dd className="font-medium">{money(breakdown?.advance_paid)}</dd></div>
        <div><dt className="text-xs text-muted-foreground">Courier COD</dt><dd className="font-semibold">{money(expectedCod)}</dd></div>
      </dl>

      {parcels.length === 0 && <p className="text-sm text-muted-foreground">No saved courier parcel. Assigned rider and rider note are not provided.</p>}

      {(openCod.length > 0 || diff !== null) && (
        <div className="flex items-start gap-2 rounded-md border border-destructive/30 bg-destructive/10 p-3 text-sm" role="alert">
          <AlertTriangle className="mt-0.5 h-4 w-4 text-destructive" />
          <div>
            <p className="font-medium">COD needs review</p>
            {diff !== null && <p>Courier COD differs from the expected Courier COD (total minus confirmed advance) by {money(diff)}. The order amount has not been changed.</p>}
          </div>
        </div>
      )}

      {parcels.map((p) => {
        const pe = events.filter((e) => e.parcel_id === p.id);
        const pc = cod.filter((c) => c.parcel_id === p.id);
        return (
          <div key={p.id} className="space-y-3 rounded-md border p-3">
            <div className="flex flex-wrap items-center gap-2">
              <Badge variant="secondary" className="capitalize">{p.provider}</Badge>
              <span className="font-mono text-sm">{p.consignment_id}</span>
              {!p.is_primary && <Badge variant="outline">Additional parcel</Badge>}
              <Badge>{stageLabel(p.shipment_stage)}</Badge>
              <span className="text-xs text-muted-foreground">Courier status: {notAvailable(p.provider_status)}</span>
            </div>
            {p.last_sync_error && <p className="text-xs text-destructive">Last sync failed ({p.last_sync_error}) at {when(p.last_sync_error_at)}</p>}

            <div className="grid grid-cols-1 gap-3 text-sm sm:grid-cols-2">
              <AssignedRiderDetails parcel={p} />
              <div className="space-y-1">
                <p className="font-medium">COD collection (courier)</p>
                <p>Booked: {money(p.booked_cod_amount)} · Current: {money(p.current_cod_amount)}</p>
                {pc.length > 0 && (
                  <ul className="space-y-1 text-xs">
                    {pc.map((c) => (
                      <li key={c.id} className="flex flex-wrap items-center gap-2">
                        <span>{money(c.previous_amount)} → {money(c.new_amount)}</span>
                        <span className="text-muted-foreground">{SOURCE_LABELS[c.source] ?? c.source} · {when(c.provider_event_at ?? c.recorded_at)}</span>
                        {c.needs_review && !c.acknowledged_at && (
                          <Button size="sm" variant="ghost" className="h-6 px-2" disabled={!!busy} onClick={() => run(c.id, () => acknowledgeCodChange(c.id), 'COD change reviewed')}>Mark reviewed</Button>
                        )}
                        {c.acknowledged_at && <span className="text-muted-foreground">Reviewed</span>}
                      </li>
                    ))}
                  </ul>
                )}
              </div>
            </div>

            {(p.delivered_items || p.returned_items) && (
              <p className="text-xs text-muted-foreground">Items recorded — delivered: {Object.values(p.delivered_items ?? {}).reduce((a, b) => a + b, 0)}, returned: {Object.values(p.returned_items ?? {}).reduce((a, b) => a + b, 0)}</p>
            )}

            {canConfirmReturn(p) && (
              <div className="space-y-2 rounded-md bg-muted/50 p-3">
                <p className="text-sm font-medium">{p.return_state === 'awaiting_confirmation' ? 'Return awaiting warehouse confirmation' : 'Parcel expected to return'}</p>
                <p className="text-xs text-muted-foreground">Confirm only after the parcel is physically in the warehouse. Stock is restored later through return inspection.</p>
                <Textarea placeholder="Receipt note (required)" value={receiptNote[p.id] ?? ''} onChange={(e) => setReceiptNote({ ...receiptNote, [p.id]: e.target.value })} maxLength={500} />
                <Button size="sm" disabled={!!busy || !(receiptNote[p.id] ?? '').trim()}
                  onClick={() => { if (window.confirm('Confirm this parcel is physically received at the warehouse?')) run(p.id, () => confirmReturnReceived(p.id, receiptNote[p.id]), 'Return collected'); }}>
                  <PackageCheck className="mr-1 h-4 w-4" /> Confirm return received
                </Button>
              </div>
            )}
            {p.return_state === 'received' && <p className="text-xs">Return collected {when(p.return_received_at)} — {p.return_receipt_reason}</p>}

            {riderHistory.isLoading ? <p className="text-xs text-muted-foreground">Loading rider assignments…</p> : riderHistory.isError && !riderHistory.data
              ? <p className="text-xs text-muted-foreground">Rider assignment history unavailable.</p>
              : <RiderAssignmentTimeline events={riderEvents} parcelId={p.id} />}

            <div>
              <p className="mb-1 text-sm font-medium">Tracking timeline</p>
              {detailsQuery.isLoading ? <p className="text-xs text-muted-foreground">Loading tracking timeline…</p> : detailsQuery.isError && !detailsQuery.data
                ? <p className="text-xs text-muted-foreground">Tracking timeline unavailable.</p> : pe.length === 0 ? <p className="text-xs text-muted-foreground">No courier events yet.</p> : (
                <ol className="space-y-2 border-l pl-3">
                  {pe.map((e) => (
                    <li key={e.id} className={`text-xs ${e.applied ? '' : 'text-muted-foreground'}`}>
                      <p className="font-medium">{e.stage ? stageLabel(e.stage) : 'Courier update'}{e.provider_status ? ` (${e.provider_status})` : ''}{!e.applied ? ' · older update, not applied' : ''}</p>
                      {e.message && <p>{e.message}</p>}
                      {e.location && <p className="flex items-center gap-1"><MapPin className="h-3 w-3" />{e.location}</p>}
                      <p className="text-muted-foreground">
                        {e.provider_event_at ? `Courier time ${when(e.provider_event_at)}` : `Received ${when(e.received_at)}`} · {SOURCE_LABELS[e.source] ?? e.source}
                      </p>
                    </li>
                  ))}
                </ol>
              )}
            </div>
          </div>
        );
      })}

      {riderHistory.isLoading && <p className="text-xs text-muted-foreground">Loading rider assignments…</p>}
      {riderHistory.isError && <div role="alert" className="flex items-center gap-2 text-sm">
        <span>Could not load rider assignment history.</span>
        <Button size="sm" variant="outline" onClick={() => riderHistory.refetch()}><RefreshCw className="mr-1 h-3.5 w-3.5" />Retry</Button>
      </div>}
      {riderHistory.hasNextPage && <Button size="sm" variant="outline" disabled={riderHistory.isFetchingNextPage}
        onClick={() => riderHistory.fetchNextPage()}>{riderHistory.isFetchingNextPage ? 'Loading…' : 'Older rider updates'}</Button>}

      {parcels.length > 0 && ['confirmed', 'shipped', 'partial_delivered'].includes(orderStatus) && (
        <details className="rounded-md border p-3 text-sm">
          <summary className="cursor-pointer font-medium">Link another parcel booked in the courier panel</summary>
          <div className="mt-2 grid grid-cols-1 gap-2 sm:grid-cols-2">
            <Input placeholder="Consignment ID" value={link.cn} onChange={(e) => setLink({ ...link, cn: e.target.value })} maxLength={100} />
            <Input placeholder="Tracking code (optional)" value={link.tracking} onChange={(e) => setLink({ ...link, tracking: e.target.value })} maxLength={100} />
            <Input placeholder="COD amount (optional)" inputMode="decimal" value={link.cod} onChange={(e) => setLink({ ...link, cod: e.target.value })} />
            <Input placeholder="Note (required)" value={link.note} onChange={(e) => setLink({ ...link, note: e.target.value })} maxLength={500} />
          </div>
          <Button size="sm" className="mt-2" disabled={!!busy || !link.cn.trim() || !link.note.trim() || (link.cod !== '' && !(Number(link.cod) >= 0))}
            onClick={() => run('link', () => linkAdditionalParcel(orderId, parcels[0].provider, link.cn.trim(), link.tracking.trim(), link.cod === '' ? null : Number(link.cod), link.note.trim()).then(() => setLink({ cn: '', tracking: '', cod: '', note: '' })), 'Parcel linked')}>
            Link parcel
          </Button>
        </details>
      )}
    </section>
  );
}
