import { useState } from 'react';
import { Link, useNavigate, useParams } from 'react-router-dom';
import { ArrowLeft, FileText, RefreshCw, MapPin, Phone, RotateCcw, Star, Truck, CreditCard } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { Separator } from '@/components/ui/separator';
import { Empty, Loading, Panel, StatusBadge, OrderStepper, Thumb, usePortal, when } from '@/components/account/shared';
import ReturnDialog from '@/components/account/ReturnDialog';
import { taka, type PortalOrder } from '@/lib/customerPortal';
import { reorder, invoiceUrl } from '@/lib/accountActions';
import { useCart } from '@/contexts/CartContext';

const METHOD = (m: string | null) => (!m || m === 'cod' ? 'Cash on Delivery' : m.charAt(0).toUpperCase() + m.slice(1));

export default function OrderDetail() {
  const { id = '' } = useParams();
  const { data, isLoading, error } = usePortal<{ order: PortalOrder }>('order', { order_id: id });
  const [returning, setReturning] = useState(false);
  const { addItem } = useCart();
  const nav = useNavigate();
  if (isLoading) return <Loading />;
  const o = data?.order;
  if (error || !o) return <Empty title="Order not found" text="This order is not in your account." cta={{ to: '/account/orders', label: 'Back to My Orders' }} />;
  const paid = o.status === 'delivered' || o.payment_status === 'paid';
  const advance = o.advance_payment_status === 'paid' ? Number(o.advance_payment_amount ?? 0) : 0;
  const closed = ['cancelled', 'returned', 'abandoned'].includes(o.status);
  const due = closed || paid ? 0 : Math.max(0, o.total - advance);
  const rr = o.return_request;

  return (
    <div className="space-y-4">
      <Link to="/account/orders" className="inline-flex items-center gap-1.5 text-sm font-medium text-muted-foreground hover:text-primary"><ArrowLeft className="h-4 w-4" />My Orders</Link>
      <Panel>
        <div className="flex flex-wrap items-start justify-between gap-3">
          <div>
            <h1 className="text-xl font-bold sm:text-2xl">Order #{o.order_number}</h1>
            <p className="text-sm text-muted-foreground">Placed on {when(o.created_at)}</p>
          </div>
          <StatusBadge status={o.status} className="text-sm" />
        </div>
        <div className="mt-5 rounded-xl border bg-background/60 p-3 sm:p-4"><OrderStepper order={o} /></div>
        {o.tracking_code && (
          <p className="mt-3 flex flex-wrap items-center gap-2 text-sm"><Truck className="h-4 w-4 text-primary" />Courier tracking code: <b className="font-mono">{o.tracking_code}</b>
            <Link to={`/track-order?order=${encodeURIComponent(o.order_number)}`} className="font-semibold text-primary">Live tracking →</Link></p>
        )}
        <div className="mt-4 flex flex-wrap gap-2">
          <Button asChild className="rounded-full"><a href={invoiceUrl(o)} target="_blank" rel="noreferrer"><FileText className="mr-2 h-4 w-4" />Invoice / Download PDF</a></Button>
          <Button variant="outline" className="rounded-full" onClick={() => reorder(o, addItem, () => nav('/cart'))}><RefreshCw className="mr-2 h-4 w-4" />Reorder</Button>
          {o.can_request_return && <Button variant="outline" className="rounded-full" onClick={() => setReturning(true)}><RotateCcw className="mr-2 h-4 w-4" />Return / Refund</Button>}
        </div>
      </Panel>

      {rr && (
        <Panel className="border-primary/30 bg-primary/[0.03]">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <p className="font-semibold">Return request</p>
            <span className="rounded-full border bg-card px-3 py-1 text-xs font-semibold capitalize">{rr.status}</span>
          </div>
          <p className="mt-1 text-sm text-muted-foreground">Sent {when(rr.created_at)} · reason: {rr.reason.replace(/_/g, ' ')}</p>
          {rr.staff_note && <p className="mt-2 rounded-lg bg-muted p-2.5 text-sm">{rr.staff_note}</p>}
          <Link to="/account/returns" className="mt-2 inline-block text-sm font-semibold text-primary">All returns →</Link>
        </Panel>
      )}

      <div className="grid gap-4 lg:grid-cols-[minmax(0,1fr)_20rem]">
        <Panel>
          <h2 className="mb-3 font-bold">Items ({o.items.length})</h2>
          <div className="divide-y">
            {o.items.map((i) => (
              <div key={i.id} className="flex gap-3 py-3 first:pt-0 last:pb-0">
                <Thumb src={i.image_url} alt={i.product_name} className="h-16 w-16 sm:h-20 sm:w-20" />
                <div className="min-w-0 flex-1">
                  {i.slug ? <Link to={`/product/${i.slug}`} className="line-clamp-2 text-sm font-semibold hover:text-primary">{i.product_name}</Link> : <p className="text-sm font-semibold">{i.product_name}</p>}
                  <p className="text-xs text-muted-foreground">{[i.size, i.color].filter(Boolean).join(' · ')}{i.size || i.color ? ' · ' : ''}Qty {i.quantity} × {taka(i.product_price)}</p>
                  {o.status === 'delivered' && <Link to="/account/reviews" className="mt-1 inline-flex items-center gap-1 text-xs font-semibold text-primary"><Star className="h-3 w-3" />Write a review</Link>}
                </div>
                <p className="text-sm font-bold">{taka(i.total)}</p>
              </div>
            ))}
          </div>
        </Panel>
        <div className="space-y-4">
          <Panel>
            <h2 className="mb-3 flex items-center gap-2 font-bold"><CreditCard className="h-4 w-4 text-primary" />Payment</h2>
            <dl className="space-y-1.5 text-sm">
              <div className="flex justify-between"><dt className="text-muted-foreground">Subtotal</dt><dd>{taka(o.subtotal)}</dd></div>
              {o.discount_amount ? <div className="flex justify-between"><dt className="text-muted-foreground">Discount</dt><dd className="text-green-600">−{taka(o.discount_amount)}</dd></div> : null}
              <div className="flex justify-between"><dt className="text-muted-foreground">Delivery</dt><dd>{o.shipping_cost > 0 ? taka(o.shipping_cost) : 'Free'}</dd></div>
              <Separator className="my-2" />
              <div className="flex justify-between text-base font-bold"><dt>Total</dt><dd className="text-primary">{taka(o.total)}</dd></div>
              <div className="flex justify-between pt-1"><dt className="text-muted-foreground">Method</dt><dd>{METHOD(o.advance_payment_method)}</dd></div>
              {advance > 0 && <div className="flex justify-between"><dt className="text-muted-foreground">Advance paid</dt><dd>{taka(advance)}</dd></div>}
              <div className="flex justify-between"><dt className="text-muted-foreground">{paid ? 'Payment' : closed ? 'Payment' : 'To pay on delivery'}</dt>
                <dd className={paid ? 'font-semibold text-green-600' : 'font-semibold'}>{paid ? 'Paid' : closed ? '—' : taka(due)}</dd></div>
            </dl>
          </Panel>
          <Panel>
            <h2 className="mb-3 flex items-center gap-2 font-bold"><MapPin className="h-4 w-4 text-primary" />Delivery address</h2>
            <p className="text-sm font-semibold">{o.customer_name}</p>
            <p className="mt-0.5 flex items-center gap-1.5 text-sm text-muted-foreground"><Phone className="h-3.5 w-3.5" />{o.customer_phone.replace(/^880/, '0')}</p>
            <p className="mt-1 text-sm text-muted-foreground">{o.customer_address}</p>
          </Panel>
        </div>
      </div>
      {returning && <ReturnDialog order={o} onClose={() => setReturning(false)} />}
    </div>
  );
}
