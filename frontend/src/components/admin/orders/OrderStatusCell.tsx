import PurchaseStatus from './PurchaseStatus';
import { useState } from 'react';
import { ChevronDown, Clock, Loader2, PhoneCall, Truck, UserCheck } from 'lucide-react';
import { format } from '@/lib/bdDate';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import {
  DropdownMenu, DropdownMenuContent, DropdownMenuItem, DropdownMenuLabel, DropdownMenuSeparator, DropdownMenuTrigger,
} from '@/components/ui/dropdown-menu';
import {
  AlertDialog, AlertDialogAction, AlertDialogCancel, AlertDialogContent, AlertDialogDescription, AlertDialogFooter,
  AlertDialogHeader, AlertDialogTitle,
} from '@/components/ui/alert-dialog';
import { Tooltip, TooltipContent, TooltipProvider, TooltipTrigger } from '@/components/ui/tooltip';
import { cn } from '@/lib/utils';
import CourierListDetails from './CourierListDetails';
import { COURIER_LIST_LABELS, type CourierListDisplay } from '@/lib/courierListStage';
import { lifecycleLabel } from '@/lib/orderStage';
import { cancelReasonLabel } from './CancelReasonDialog';
import { attention, STATUS_LABEL, statusActions, type ActionContext, type StatusAction, type TransitionOrder } from '@/lib/orderTransitions';

const BADGE: Record<string, string> = {
  pending: 'bg-yellow-100 text-yellow-800 border-yellow-200',
  confirmed: 'bg-blue-100 text-blue-800 border-blue-200',
  shipped: 'bg-purple-100 text-purple-800 border-purple-200',
  delivered: 'bg-green-100 text-green-800 border-green-200',
  cancelled: 'bg-red-100 text-red-800 border-red-200',
  returned: 'bg-gray-100 text-gray-800 border-gray-200',
  partial_delivered: 'bg-amber-100 text-amber-800 border-amber-200',
  abandoned: 'bg-cyan-100 text-cyan-800 border-cyan-200',
};

interface Props {
  order: TransitionOrder;
  ctx: ActionContext;
  busy: boolean;
  onAction: (order: TransitionOrder, action: StatusAction) => void;
  compact?: boolean;
  courierDisplay?: CourierListDisplay;
  courierLoading?: boolean;
  courierError?: boolean;
}

/** Order status badge, workflow stage, who it waits on, and only the actions valid right now. */
export default function OrderStatusCell({ order, ctx, busy, onAction, compact, courierDisplay, courierLoading, courierError }: Props) {
  const [pending, setPending] = useState<StatusAction | null>(null);
  const actions = statusActions(order, ctx);
  const stage = ctx.lifecycle ? lifecycleLabel(order) : null;
  const status = STATUS_LABEL[order.status] ?? order.status;
  // A pending order that is waiting for the next call reads "Hold" (the stored status stays Pending, so Meta/SMS rules
  // and sales counts do not change).
  const onHold = order.status === 'pending' && (order.call_status === 'waiting_for_call' || order.call_status === 'needs_decision');
  const cancelReason = order.status === 'cancelled' ? (order as { cancel_reason?: string | null }).cancel_reason : null;
  const hint = attention(order, ctx.lifecycle);
  const shipmentLabel = order.status === 'shipped'
    ? COURIER_LIST_LABELS[courierError ? 'unknown' : courierDisplay?.stage ?? 'unknown'] : null;
  const run = (a: StatusAction) => (a.confirm && !(a.key === 'cancel' && ctx.lifecycle) ? setPending(a) : onAction(order, a));

  return (
    <div className={cn('flex min-w-[9rem] flex-col gap-1', compact && 'min-w-0')}>
      <div className="flex items-center gap-1">
        <Badge variant="outline" className={cn('whitespace-nowrap text-xs font-medium', onHold ? 'border-orange-200 bg-orange-100 text-orange-800' : BADGE[order.status])} aria-label={`Order status: ${onHold ? 'Hold' : status}`}>
          {shipmentLabel ?? (onHold ? 'Hold' : status)}
        </Badge>
        {actions.length > 0 ? (
          <DropdownMenu>
            <DropdownMenuTrigger asChild>
              <Button variant="ghost" size="sm" className="h-7 px-1.5" disabled={busy} aria-label={`Actions for order, current status ${status}`}>
                {busy ? <Loader2 className="h-3.5 w-3.5 animate-spin" /> : <ChevronDown className="h-3.5 w-3.5" />}
              </Button>
            </DropdownMenuTrigger>
            <DropdownMenuContent align="start" className="z-50 w-56">
              <DropdownMenuLabel className="text-xs text-muted-foreground">Next steps</DropdownMenuLabel>
              <DropdownMenuSeparator />
              {actions.map((a) => (
                <DropdownMenuItem key={a.key} disabled={busy} onSelect={() => run(a)} className={cn(a.destructive && 'text-destructive focus:text-destructive')}>
                  {a.label}
                </DropdownMenuItem>
              ))}
            </DropdownMenuContent>
          </DropdownMenu>
        ) : null}
      </div>
      {cancelReason && (
        <span className="rounded bg-red-50 px-1.5 py-1 text-[11px] leading-tight text-red-700 dark:bg-red-950/40 dark:text-red-300" title={(order as { cancel_note?: string | null }).cancel_note || 'Cancel reason'}>
          Reason: {cancelReasonLabel(cancelReason) ?? cancelReason}
        </span>
      )}
      {stage && stage !== status && <span className="text-xs font-medium text-foreground/80">{stage}</span>}
      {order.status === 'pending' && order.call_status === 'waiting_for_call' && (() => {
        const at = order.follow_up_at ? new Date(order.follow_up_at) : null;
        const due = !at || at.getTime() <= Date.now();
        const note = (order as { follow_up_note?: string | null }).follow_up_note;
        return (
          <span className={cn('flex items-start gap-1 rounded px-1.5 py-1 text-[11px] leading-tight', due ? 'bg-red-50 text-red-700 dark:bg-red-950/40 dark:text-red-300' : 'bg-amber-50 text-amber-800 dark:bg-amber-950/40 dark:text-amber-200')}>
            <PhoneCall className="mt-px h-3 w-3 shrink-0" />
            <span>
              {due ? 'Call now' : 'Call again'}{at ? ` · ${format(at, 'dd MMM, h:mm a')}` : ''}
              {note && <span className="block opacity-80">{note}</span>}
            </span>
          </span>
        );
      })()}
      {order.status === 'partial_delivered' && (() => {
        const o = order as unknown as { cod_collected?: number | string | null; total?: number | string | null };
        if (o.cod_collected == null || o.total == null) return null;
        const got = Number(o.cod_collected);
        const all = Number(o.total);
        const fmt = (n: number) => `৳${Math.round(n).toLocaleString('en-US')}`;
        return (
          <span className="rounded bg-amber-50 px-1.5 py-1 text-[11px] leading-tight text-amber-900 dark:bg-amber-950/40 dark:text-amber-200">
            Courier collected {fmt(got)} of {fmt(all)}
            <span className="block">{order.return_status === 'inspected' ? `Return received · goods back ≈ ${fmt(Math.max(0, all - got))}` : `Return of ≈ ${fmt(Math.max(0, all - got))} not received yet`}</span>
          </span>
        );
      })()}
      {order.status === 'shipped' && <CourierListDetails display={courierDisplay} loading={courierLoading} error={courierError} />}
      {hint.kind !== 'none' && !(order.status === 'pending' && order.call_status === 'waiting_for_call') && (
        <TooltipProvider delayDuration={200}>
          <Tooltip>
            <TooltipTrigger asChild>
              <span className={cn('flex items-center gap-1 text-[11px] leading-tight', hint.kind === 'courier' ? 'text-muted-foreground' : 'text-primary')} tabIndex={0}>
                {hint.kind === 'courier' ? <Truck className="h-3 w-3 shrink-0" /> : <UserCheck className="h-3 w-3 shrink-0" />}
                {hint.text}
              </span>
            </TooltipTrigger>
            <TooltipContent>{hint.kind === 'courier' ? 'Waiting for the courier. Status changes only when the courier reports it.' : 'Waiting for a staff action.'}</TooltipContent>
          </Tooltip>
        </TooltipProvider>
      )}
      {hint.kind === 'none' && actions.length === 0 && (
        <span className="flex items-center gap-1 text-[11px] text-muted-foreground"><Clock className="h-3 w-3" />No further action</span>
      )}

      <PurchaseStatus orderId={order.id} status={order.status} createdAt={(order as { created_at?: string }).created_at} version={order.updated_at} />

      <AlertDialog open={!!pending} onOpenChange={(o) => !o && setPending(null)}>
        <AlertDialogContent>
          <AlertDialogHeader>
            <AlertDialogTitle>{pending?.label}?</AlertDialogTitle>
            <AlertDialogDescription>{pending?.confirm}</AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter>
            <AlertDialogCancel>Go back</AlertDialogCancel>
            <AlertDialogAction
              className={cn(pending?.destructive && 'bg-destructive text-destructive-foreground hover:bg-destructive/90')}
              onClick={() => { if (pending) onAction(order, pending); setPending(null); }}
            >
              {pending?.label}
            </AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>
    </div>
  );
}
