import { useState } from 'react';
import { Link } from 'react-router-dom';
import { Truck } from 'lucide-react';
import { Empty, Loading, PageTitle, Panel, StatusBadge, OrderStepper, usePortal, when } from '@/components/account/shared';
import { STATUS_LABEL, type PortalOrder } from '@/lib/customerPortal';
import { cn } from '@/lib/utils';

export default function Track() {
  const { data, isLoading } = usePortal<{ orders: PortalOrder[] }>('orders');
  const [pick, setPick] = useState<string | null>(null);
  if (isLoading) return <Loading />;
  const orders = data?.orders ?? [];
  const live = orders.filter((o) => ['pending', 'confirmed', 'shipped'].includes(o.status));
  const list = live.length ? live : orders.slice(0, 5);
  const o = orders.find((x) => x.id === pick) ?? list[0];
  if (!o) return <Empty title="Nothing to track yet" text="Once you place an order, you can follow it here." cta={{ to: '/shop', label: 'Start Shopping' }} />;
  return (
    <div>
      <PageTitle title="Track Order" hint={live.length ? 'Your orders on the way' : 'You have no active orders. Showing your latest.'} />
      <div className="mb-4 flex gap-2 overflow-x-auto pb-1">
        {list.map((x) => (
          <button key={x.id} onClick={() => setPick(x.id)} className={cn('shrink-0 rounded-full border px-4 py-2 text-sm font-semibold', x.id === o.id ? 'border-primary bg-primary text-primary-foreground' : 'bg-card')}>#{x.order_number}</button>
        ))}
      </div>
      <Panel>
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div><p className="text-lg font-bold">Order #{o.order_number}</p><p className="text-xs text-muted-foreground">Placed {when(o.created_at)}</p></div>
          <StatusBadge status={o.status} className="text-sm" />
        </div>
        <div className="mt-5 rounded-xl border bg-background/60 p-3 sm:p-4"><OrderStepper order={o} /></div>
        {o.tracking_code && <p className="mt-4 flex items-center gap-2 text-sm"><Truck className="h-4 w-4 text-primary" />Courier code: <b className="font-mono">{o.tracking_code}</b></p>}
        <h2 className="mb-2 mt-5 font-bold">Updates</h2>
        <ol className="space-y-3 border-l-2 border-border pl-4">
          {[...o.history].reverse().map((h, i) => (
            <li key={i} className="relative"><span className="absolute -left-[1.4rem] top-1.5 h-2.5 w-2.5 rounded-full bg-primary" />
              <p className="text-sm font-semibold">{STATUS_LABEL[h.status] ?? h.status}</p><p className="text-xs text-muted-foreground">{when(h.at)}</p></li>
          ))}
          <li className="relative"><span className="absolute -left-[1.4rem] top-1.5 h-2.5 w-2.5 rounded-full bg-primary" /><p className="text-sm font-semibold">Order placed</p><p className="text-xs text-muted-foreground">{when(o.created_at)}</p></li>
        </ol>
        <Link to={`/account/orders/${o.id}`} className="mt-4 inline-block text-sm font-semibold text-primary">Full order details →</Link>
      </Panel>
    </div>
  );
}
