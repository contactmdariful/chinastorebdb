import { Link } from 'react-router-dom';
import { RotateCcw } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { toast } from 'sonner';
import { Empty, Loading, PageTitle, Panel, StatusBadge, usePortal, useRefreshPortal, when } from '@/components/account/shared';
import { REASON_LABEL } from '@/components/account/ReturnDialog';
import { portal, taka, type ReturnRequest } from '@/lib/customerPortal';

const LABEL: Record<string, string> = { requested: 'Waiting for review', approved: 'Approved - send the item back', rejected: 'Not accepted', received: 'Item received', refunded: 'Refunded', cancelled: 'Cancelled' };

export default function Returns() {
  const { data, isLoading } = usePortal<{ requests: ReturnRequest[]; courier_returns: { order_id: string; order_number: string; status: string; total: number }[]; return_days: number }>('returns');
  const refresh = useRefreshPortal();
  if (isLoading) return <Loading />;
  const reqs = data?.requests ?? [];
  const courier = data?.courier_returns ?? [];
  const cancel = async (id: string) => { try { await portal('cancel-return', { id }); refresh(); toast.success('Request cancelled'); } catch (e) { toast.error((e as Error).message); } };
  return (
    <div>
      <PageTitle title="Returns & Refunds" hint={`You can ask for a return within ${data?.return_days ?? 7} days of delivery. Open a delivered order and tap Return / Refund.`} />
      {reqs.length === 0 && courier.length === 0 ? <Empty icon={<RotateCcw className="h-6 w-6" />} title="No returns" text="Nothing to show. If something is wrong with an order, we will make it right." cta={{ to: '/account/orders', label: 'My Orders' }} /> : (
        <div className="space-y-3">
          {reqs.map((r) => (
            <Panel key={r.id}>
              <div className="flex flex-wrap items-center justify-between gap-2">
                <Link to={`/account/orders/${r.order_id}`} className="font-bold hover:text-primary">Order #{r.order_number}</Link>
                <span className="rounded-full border bg-card px-3 py-1 text-xs font-semibold">{LABEL[r.status] ?? r.status}</span>
              </div>
              <p className="mt-1 text-sm text-muted-foreground">{REASON_LABEL[r.reason] ?? r.reason} · sent {when(r.created_at)}</p>
              {r.details && <p className="mt-2 text-sm">{r.details}</p>}
              {r.staff_note && <p className="mt-2 rounded-lg bg-muted p-2.5 text-sm"><b>Zabely:</b> {r.staff_note}</p>}
              {r.status === 'requested' && <Button size="sm" variant="outline" className="mt-3 rounded-full" onClick={() => cancel(r.id)}>Cancel request</Button>}
            </Panel>
          ))}
          {courier.map((c) => (
            <Panel key={c.order_id} className="flex flex-wrap items-center justify-between gap-2">
              <div><Link to={`/account/orders/${c.order_id}`} className="font-bold hover:text-primary">Order #{c.order_number}</Link><p className="text-xs text-muted-foreground">Came back to us by courier · {taka(c.total)}</p></div>
              <StatusBadge status={c.status} />
            </Panel>
          ))}
        </div>
      )}
    </div>
  );
}
