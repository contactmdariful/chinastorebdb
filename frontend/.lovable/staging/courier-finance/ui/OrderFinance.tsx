import { useState } from 'react';
import { useQuery } from '@tanstack/react-query';
import { Button } from '@/components/ui/button';
import { format } from '@/lib/bdDate';
import { actualDeduction } from '../finance';
import { orderFinance, type FinanceOrder } from '../ledger';
import { fetchHistory, fetchOrder } from './repository';
export const money = (v: number | null | undefined) => typeof v === 'number' && Number.isFinite(v) ? `৳${v.toLocaleString('en-BD',{ maximumFractionDigits:2 })}` : 'Pending';
export const when = (v: string | null) => v && Number.isFinite(Date.parse(v)) ? format(new Date(v),'dd MMM yyyy, h:mm a') : 'Not available';
function ParcelHistory({ parcelId, scope }: { parcelId: string; scope: string }) {
 const [page,setPage] = useState(0);
 const q = useQuery({ queryKey:['courier-finance',scope,'history',parcelId,page],queryFn:()=>fetchHistory(parcelId,page) });
 if(q.isLoading) return <p>Loading charge history…</p>;
 if(q.isError) return <div role="alert">Charge history unavailable. <Button variant="outline" onClick={()=>q.refetch()}>Retry</Button></div>;
 return <div className="space-y-2 text-xs">{q.data?.length===0 && <p>No charge revisions.</p>}{q.data?.map(e=><div key={e.id} className="border-b py-2">
 <p>{e.kind==='actual' ? `${money(e.previous && 'totalDeduction' in e.previous ? actualDeduction(e.previous) : null)} → ${money('totalDeduction' in e.updated ? actualDeduction(e.updated) : null)}` : `Estimate ${money(e.previous && 'estimate' in e.previous ? e.previous.estimate : null)} → ${money('estimate' in e.updated ? e.updated.estimate : null)}`}</p>
 <p>{e.source} · {e.result} · {when(e.event_at)}</p><p className="break-all">Evidence: {e.evidence_reference}</p>
 </div>)}<div className="flex gap-2"><Button variant="outline" size="sm" disabled={page===0} onClick={()=>setPage(p=>p-1)}>Previous</Button><Button variant="outline" size="sm" disabled={(q.data?.length ?? 0)<50} onClick={()=>setPage(p=>p+1)}>Older changes</Button></div></div>;
}
export function OrderFinanceView({ order, scope }: { order: FinanceOrder; scope: string }) {
 const f = orderFinance(order);
 const entries: [string,number|null][] = [['Product selling price',f.productPrice],['Customer delivery charge',f.customerDeliveryCharge],['Actual courier cost',f.actual],['Zabely absorbed courier cost',f.absorbed],['Delivery charge surplus',f.surplus],['Product revenue after courier cost',f.productRevenueAfterCourier],['Estimated courier cost',f.estimate]];
 return <section aria-label="Order courier finance" className="space-y-4 border-t pt-4">
 <h3 className="font-semibold">Courier cost · Order #{order.number}</h3>
 <dl className="grid gap-x-6 gap-y-3 sm:grid-cols-2">{entries.map(([label,value])=><div key={label} className="flex justify-between gap-3 text-sm"><dt className="text-muted-foreground">{label}</dt><dd className="shrink-0 font-medium tabular-nums">{money(value)}</dd></div>)}</dl>
 {f.pendingParcels>0 && <p className="text-sm text-muted-foreground">Actual cost pending · {f.pendingParcels} parcel{f.pendingParcels===1?'':'s'} unconfirmed{f.knownActualSubtotal!==null ? ` · Confirmed subtotal ${money(f.knownActualSubtotal)}`:''}</p>}
 {order.parcels.length===0 && <p className="text-sm text-muted-foreground">No verified parcel finance record.</p>}
 <div className="space-y-3">{order.parcels.map(p=><details key={p.id} className="border-b pb-3"><summary className="cursor-pointer text-sm font-medium">{p.provider} · {p.consignmentId} · {money(actualDeduction(p.charge))}{p.changed?' · Charge changed':''}</summary>
 <dl className="mt-3 grid gap-2 text-xs sm:grid-cols-2"><div><dt>Delivery component</dt><dd>{money(p.charge?.delivery)}</dd></div><div><dt>COD fee</dt><dd>{money(p.charge?.codFee)}</dd></div><div><dt>VAT / tax</dt><dd>{money(p.charge?.tax)}</dd></div><div><dt>Confirmed return charge</dt><dd>{money(p.charge?.returnCharge)}</dd></div><div><dt>Other charges</dt><dd>{money(p.charge?.other)}</dd></div><div><dt>Estimated cost</dt><dd>{money(p.estimate)}</dd></div><div><dt>Source</dt><dd>{p.charge?.source ?? 'Not available'}</dd></div><div><dt>Last courier update</dt><dd>{when(p.charge?.verifiedAt ?? null)}</dd></div><div className="break-all"><dt>Evidence</dt><dd>{p.charge?.reference ?? 'Not available'}</dd></div></dl>
 <ParcelHistory parcelId={p.id} scope={scope}/></details>)}</div></section>;
}
/** Mount next to existing order totals only after approved activation; no money/status writes. */
export default function OrderFinance({ orderId, scope }: { orderId: string; scope: string }) {
 const q=useQuery({ queryKey:['courier-finance',scope,'order',orderId],queryFn:()=>fetchOrder(orderId) });
 if(q.isLoading) return <p className="text-sm">Loading courier cost…</p>;
 if(q.isError) return <div role="alert" className="text-sm">Courier finance unavailable. <Button variant="outline" size="sm" onClick={()=>q.refetch()}>Retry</Button></div>;
 if(!q.data) return <p className="text-sm text-muted-foreground">Courier cost pending · no booked parcel finance record.</p>;
 return <OrderFinanceView order={q.data} scope={scope}/>;
}
