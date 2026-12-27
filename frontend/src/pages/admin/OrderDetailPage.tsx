import { useQuery } from '@tanstack/react-query';
import LandingBadge from '@/components/admin/orders/LandingBadge';
import SourceBadge from '@/components/admin/orders/SourceBadge';
import { Link, useNavigate, useParams } from 'react-router-dom';
import { ArrowLeft, Loader2, Pencil } from 'lucide-react';
import { useEffect, useMemo, useRef, useState } from 'react';
import { UserCog } from 'lucide-react';
import { useOrderLock } from '@/hooks/useOrderLock';
import AdminLayout from '@/components/admin/AdminLayout';
import OrderDetails from '@/components/admin/OrderDetails';
import OrderQuickEdit from '@/components/admin/orders/OrderQuickEdit';
import OrderGeoPanel from '@/components/admin/orders/OrderGeoPanel';
import ConsignmentLine from '@/components/admin/orders/ConsignmentLine';
import { Button } from '@/components/ui/button';
import { supabase } from '@/integrations/supabase/client';
import { format } from '@/lib/bdDate';
import type { Order } from '@/types/database';
import OrderTeamBar from '@/components/admin/orders/OrderTeamBar';
import LeaveNoteDialog from '@/components/admin/orders/LeaveNoteDialog';
import { PinnedNotes } from '@/components/admin/orders/OrderNotesPanel';
import { useIsOrderBoss, useOrderNotes, useOrderTeamSettings } from '@/hooks/useOrderTeam';
import { useLeaveGuard } from '@/hooks/useLeaveGuard';
import { useAuth } from '@/contexts/AuthContext';
import { isUuid, orderPath, showAddress } from '@/lib/adminPaths';

/**
 * Full order page (/admin/orders/:id): customer, items and the bill first; courier, profit,
 * timeline and the rest beside/below. Same editing as before — only the place changed.
 */
export default function OrderDetailPage() {
  // The address carries the order number (/admin/orders/514); an incomplete order (no number yet) or an old link uses the id.
  const { id: param } = useParams<{ id: string }>();
  const byId = isUuid(param);
  const navigate = useNavigate();
  const [quickEdit, setQuickEdit] = useState(false);
  const body = useRef<HTMLDivElement>(null);
  // Under 'admin-orders' so every save that refreshes the list refreshes this page too.
  const { data: order, isLoading, error } = useQuery({
    queryKey: ['admin-orders', 'detail', param],
    enabled: !!param,
    queryFn: async () => {
      const { data, error } = await supabase.from('orders').select('*').eq(byId ? 'id' : 'order_number', param!).maybeSingle();
      if (error) throw error;
      return data as unknown as Order | null;
    },
  });
  const id = order?.id ?? (byId ? param : undefined);
  const lock = useOrderLock(id);
  // "No action without a note": leaving a Pending order that was opened, changed nothing and got no note asks what happened.
  const { user } = useAuth();
  const boss = useIsOrderBoss();
  const team = useOrderTeamSettings();
  const { data: notes } = useOrderNotes(id);
  const visitStart = useRef(Date.now());
  const openedStatus = useRef<string | null>(null);
  if (order && openedStatus.current === null) openedStatus.current = order.status;
  const notedThisVisit = useMemo(() => !!user && (notes ?? []).some((n) => n.user_id === user.id && new Date(`${n.created_at.replace(' ', 'T')}Z`).getTime() >= visitStart.current - 2000), [notes, user]);
  const guardOn = team.requireNoteOnLeave && !!order && !order.is_deleted && order.status === 'pending' && openedStatus.current === 'pending' && !(order as { first_contact_at?: string | null }).first_contact_at && !lock.locked && !notedThisVisit && !!notes;
  const [leaving, setLeaving] = useState<null | (() => void)>(null);
  useLeaveGuard(guardOn, (proceed) => setLeaving(() => proceed), navigate);
  useEffect(() => { if (order) showAddress(orderPath(order)); }, [order?.id, order?.order_number]);
  // Another staff member has this order open: it is read-only here (inert = no clicks, no typing, no tabbing in).
  useEffect(() => {
    const el = body.current;
    if (!el) return;
    if (lock.locked) el.setAttribute('inert', ''); else el.removeAttribute('inert');
  }, [lock.locked, id]);

  return (
    <AdminLayout hideBreadcrumb>
      <div className="mx-auto w-full max-w-7xl space-y-4">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div className="flex min-w-0 items-center gap-3">
            <Button variant="outline" size="icon" className="shrink-0" aria-label="Back to orders"
              onClick={() => { const back = () => (window.history.length > 1 ? navigate(-1) : navigate('/admin/orders')); if (guardOn) setLeaving(() => back); else back(); }}>
              <ArrowLeft className="h-4 w-4" />
            </Button>
            <div className="min-w-0">
              <h1 className="flex flex-wrap items-center gap-2 text-2xl font-bold tracking-tight">Order #{order?.order_number ?? '…'}<LandingBadge slug={(order as any)?.landing_slug} />{order && <SourceBadge order={order as any} />}</h1>
              {order && (
                <p className="text-sm text-muted-foreground">
                  {format(new Date(order.created_at), 'dd MMM yyyy, hh:mm a')} · {order.customer_name}
                </p>
              )}
              {order?.consignment_id && <ConsignmentLine id={order.consignment_id} tracking={order.tracking_code} />}
            </div>
          </div>
          {order && !order.is_deleted && !lock.locked && (
            <Button variant="outline" className="gap-1.5" onClick={() => setQuickEdit(true)}><Pencil className="h-4 w-4" />Quick edit</Button>
          )}
        </div>

        {order && !order.is_deleted && <OrderTeamBar order={order as never} disabled={lock.locked} />}
        {order && <PinnedNotes orderId={order.id} />}
        {lock.holder && (
          <div role="status" className="flex flex-wrap items-center justify-between gap-2 rounded-lg border border-amber-300 bg-amber-50 p-3 text-sm text-amber-900 dark:border-amber-800 dark:bg-amber-950/40 dark:text-amber-100">
            <span className="flex items-center gap-2"><UserCog className="h-4 w-4 shrink-0" /><span><b>{lock.holder.user_name}</b> is working on this order. You can only view it for now.</span></span>
            <Button size="sm" variant="outline" onClick={() => void lock.takeOver()}>Take over</Button>
            {lock.error && <span className="w-full text-xs text-red-700">{lock.error}</span>}
          </div>
        )}
        {isLoading ? (
          <div className="flex justify-center py-20"><Loader2 className="h-6 w-6 animate-spin text-muted-foreground" /></div>
        ) : error || !order ? (
          <div className="rounded-lg border p-10 text-center">
            <p className="font-medium">{error ? 'Could not load this order.' : 'Order not found.'}</p>
            <Link to="/admin/orders" className="mt-2 inline-block text-sm text-primary hover:underline">Back to orders</Link>
          </div>
        ) : (
          <div ref={body} className={lock.locked ? 'opacity-60' : undefined}>
            <OrderGeoPanel key={order.id + String((order as unknown as { geo_source?: string }).geo_source)} order={order as never} />
            <OrderDetails order={order} layout="page" />
          </div>
        )}
      </div>
      {order && <LeaveNoteDialog open={!!leaving} orderId={order.id} minChars={team.minNoteChars} canSkip={boss}
        onDone={() => { const go = leaving; setLeaving(null); go?.(); }} onStay={() => setLeaving(null)} />}
      <OrderQuickEdit order={order ?? null} open={quickEdit} onOpenChange={setQuickEdit} onOpenDetails={() => setQuickEdit(false)} />
    </AdminLayout>
  );
}
