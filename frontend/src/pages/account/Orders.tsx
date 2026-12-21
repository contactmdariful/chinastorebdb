import { useMemo, useState } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import { Search, FileText, RefreshCw, ArrowRight } from 'lucide-react';
import { Input } from '@/components/ui/input';
import { Button } from '@/components/ui/button';
import { cn } from '@/lib/utils';
import { Empty, Loading, PageTitle, Panel, StatusBadge, Thumb, usePortal, when } from '@/components/account/shared';
import { taka, type PortalOrder } from '@/lib/customerPortal';
import { reorder, invoiceUrl } from '@/lib/accountActions';
import { useCart } from '@/contexts/CartContext';

const FILTERS = [
  { key: 'all', label: 'All', match: () => true },
  { key: 'active', label: 'In Progress', match: (o: PortalOrder) => ['pending', 'confirmed', 'shipped'].includes(o.status) },
  { key: 'delivered', label: 'Delivered', match: (o: PortalOrder) => ['delivered', 'partial_delivered'].includes(o.status) },
  { key: 'returned', label: 'Returned', match: (o: PortalOrder) => o.status === 'returned' },
  { key: 'cancelled', label: 'Cancelled', match: (o: PortalOrder) => o.status === 'cancelled' },
];

export default function Orders() {
  const { data, isLoading, error } = usePortal<{ orders: PortalOrder[] }>('orders');
  const [filter, setFilter] = useState('all');
  const [q, setQ] = useState('');
  const { addItem } = useCart();
  const nav = useNavigate();
  const orders = data?.orders ?? [];
  const list = useMemo(() => {
    const f = FILTERS.find((x) => x.key === filter)!;
    const s = q.trim().toLowerCase();
    return orders.filter((o) => f.match(o) && (!s || o.order_number.toLowerCase().includes(s) || o.items.some((i) => i.product_name.toLowerCase().includes(s))));
  }, [orders, filter, q]);

  if (isLoading) return <Loading />;
  if (error) return <Empty title="Could not load your orders" text={(error as Error).message} />;
  return (
    <div>
      <PageTitle title="My Orders" hint={`${orders.length} order${orders.length === 1 ? '' : 's'} in your history`} />
      <div className="mb-4 space-y-3">
        <div className="relative">
          <Search className="absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-muted-foreground" />
          <Input value={q} onChange={(e) => setQ(e.target.value)} placeholder="Search by order number or product…" className="h-11 rounded-full pl-10" />
        </div>
        <div className="flex flex-wrap gap-2">
          {FILTERS.map((f) => (
            <button key={f.key} onClick={() => setFilter(f.key)} className={cn('rounded-full border px-3.5 py-1.5 text-sm font-medium transition-colors',
              filter === f.key ? 'border-primary bg-primary text-primary-foreground' : 'border-border bg-card hover:bg-muted')}>
              {f.label}<span className="ml-1.5 opacity-70">{orders.filter(f.match).length}</span>
            </button>
          ))}
        </div>
      </div>
      {list.length === 0 ? <Empty title="No orders found" text="Try another filter or search." cta={{ to: '/shop', label: 'Start Shopping' }} /> : (
        <div className="space-y-3">
          {list.map((o) => (
            <Panel key={o.id}>
              <div className="flex flex-wrap items-start justify-between gap-2">
                <div>
                  <Link to={`/account/orders/${o.id}`} className="font-bold hover:text-primary">Order #{o.order_number}</Link>
                  <p className="text-xs text-muted-foreground">{when(o.created_at)}</p>
                </div>
                <StatusBadge status={o.status} />
              </div>
              <div className="mt-3 flex flex-wrap gap-2">
                {o.items.slice(0, 4).map((i) => <Thumb key={i.id} src={i.image_url} alt={i.product_name} className="h-14 w-14" />)}
                {o.items.length > 4 && <span className="flex h-14 w-14 items-center justify-center rounded-xl bg-muted text-sm font-semibold">+{o.items.length - 4}</span>}
                <div className="min-w-[10rem] flex-1 self-center">
                  <p className="line-clamp-1 text-sm font-medium">{o.items.map((i) => i.product_name).join(', ')}</p>
                  <p className="text-sm text-muted-foreground">{o.items.reduce((s, i) => s + i.quantity, 0)} item(s) · <b className="text-foreground">{taka(o.total)}</b></p>
                </div>
              </div>
              <div className="mt-3 flex flex-wrap gap-2">
                <Button asChild size="sm" className="rounded-full"><Link to={`/account/orders/${o.id}`}>View Details <ArrowRight className="ml-1 h-3.5 w-3.5" /></Link></Button>
                <Button asChild size="sm" variant="outline" className="rounded-full"><a href={invoiceUrl(o)} target="_blank" rel="noreferrer"><FileText className="mr-1.5 h-3.5 w-3.5" />Invoice</a></Button>
                {['delivered', 'partial_delivered', 'cancelled', 'returned'].includes(o.status) && (
                  <Button size="sm" variant="ghost" className="rounded-full" onClick={() => reorder(o, addItem, () => nav('/cart'))}><RefreshCw className="mr-1.5 h-3.5 w-3.5" />Reorder</Button>
                )}
              </div>
            </Panel>
          ))}
        </div>
      )}
    </div>
  );
}
