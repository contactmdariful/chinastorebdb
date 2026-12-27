import { useState } from 'react';
import { useMutation, useQueryClient } from '@tanstack/react-query';
import { supabase } from '@/integrations/supabase/client';
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from '@/components/ui/dialog';
import { Button } from '@/components/ui/button';
import { Badge } from '@/components/ui/badge';
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from '@/components/ui/select';
import { CANCEL_REASONS } from '@/components/admin/orders/CancelReasonDialog';
import { useToast } from '@/hooks/use-toast';
import { useSendOrderNotification } from '@/hooks/useSmsNotification';
import { Loader2, AlertTriangle, CheckCircle, RefreshCw } from 'lucide-react';
import { Order, OrderStatus } from '@/types/database';
import { DEFAULT_SMS_NOTIFY_STATUSES, ACTIVE_STATUSES } from '@/lib/orderLifecycle';
import { applyStatusChange, transitionError, type Status, type TransitionOrder } from '@/lib/orderTransitions';
import { LIFECYCLE_3C_ENABLED } from '@/lib/lifecycleFeature';

interface BulkStatusModalProps {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  selectedOrders: Order[];
  onComplete: () => void;
}

// Excludes 'abandoned' — abandoned orders are not manually bulk-transitioned.
const ORDER_STATUSES: OrderStatus[] = [...ACTIVE_STATUSES, 'delivered', 'partial_delivered', 'cancelled', 'returned'];
const SMS_TRIGGER_STATUSES: OrderStatus[] = [...DEFAULT_SMS_NOTIFY_STATUSES, 'pending'];


const STATUS_LABELS: Record<OrderStatus, string> = {
  pending: 'Pending',
  confirmed: 'Confirmed',
  shipped: 'Shipped',
  delivered: 'Delivered',
  cancelled: 'Cancelled',
  returned: 'Returned',
  partial_delivered: 'Partial Delivered',
  abandoned: 'Incomplete',
};

const statusColors: Record<OrderStatus, string> = {
  pending: 'bg-yellow-100 text-yellow-800',
  confirmed: 'bg-blue-100 text-blue-800',
  shipped: 'bg-purple-100 text-purple-800',
  delivered: 'bg-green-100 text-green-800',
  cancelled: 'bg-red-100 text-red-800',
  returned: 'bg-gray-100 text-gray-800',
  partial_delivered: 'bg-amber-100 text-amber-800',
  abandoned: 'bg-cyan-100 text-cyan-800',
};

const BulkStatusModal = ({
  open,
  onOpenChange,
  selectedOrders,
  onComplete,
}: BulkStatusModalProps) => {
  const [targetStatus, setTargetStatus] = useState<OrderStatus | ''>('');
  const [cancelReason, setCancelReason] = useState<string>('');
  const { toast } = useToast();
  const queryClient = useQueryClient();
  const sendNotification = useSendOrderNotification();

  const updateStatusMutation = useMutation({
    mutationFn: async ({ orderIds, status, reason }: { orderIds: string[]; status: OrderStatus; reason?: string }) => {
      // Only orders whose current status allows the move are sent; each write is compare-and-set and the
      // server guard re-validates it. Cancellation with a reason stays a per-order action.
      const targets = selectedOrders.filter((o) => orderIds.includes(o.id));
      const results = await Promise.allSettled(
        targets.map(async (o) => {
          await applyStatusChange({
            update: async (id, from, to) => {
              const { data, error } = await supabase.from('orders').update({ status: to as OrderStatus, ...(to === 'cancelled' && reason ? { cancel_reason: reason } : {}) } as never).eq('id', id).eq('status', from as OrderStatus).select('id');
              return { rows: data?.length ?? 0, error };
            },
          }, o as unknown as TransitionOrder, status as Status, { lifecycle: LIFECYCLE_3C_ENABLED });
          return o.id;
        })
      );
      const succeededIds = results.flatMap((r, i) => (r.status === 'fulfilled' ? [targets[i].id] : []));
      const successful = succeededIds.length;
      const failed = results.filter((r) => r.status === 'rejected').length;

      return { successful, failed, status, succeededIds };
    },
    onSuccess: (data) => {
      queryClient.invalidateQueries({ queryKey: ['admin-orders'] });
      queryClient.invalidateQueries({ queryKey: ['admin-dashboard-summary'] });

      if (data.failed === 0) {
        toast({
          title: 'Status updated successfully',
          description: `${data.successful} order(s) marked as ${data.status}`,
        });
      } else {
        toast({
          title: 'Partial update',
          description: `${data.successful} succeeded, ${data.failed} failed`,
          variant: 'destructive',
        });
      }

      // Send SMS notifications for relevant status changes
      if ((SMS_TRIGGER_STATUSES as string[]).includes(data.status)) {
        selectedOrders.filter((o) => data.succeededIds.includes(o.id)).forEach((order) => {
          sendNotification.mutate({
            order_id: order.id,
            new_status: data.status,
          });
        });
      }

      onComplete();
      onOpenChange(false);
      setTargetStatus('');
      setCancelReason('');
    },
    onError: (error) => {
      toast({
        title: 'Error updating status',
        description: error.message,
        variant: 'destructive',
      });
    },
  });

  const handleSubmit = () => {
    if (!targetStatus) return;

    const orderIds = eligible.map((o) => o.id);
    if (orderIds.length === 0) return;
    if (targetStatus === 'cancelled' && !cancelReason) return;
    updateStatusMutation.mutate({ orderIds, status: targetStatus, reason: targetStatus === 'cancelled' ? cancelReason : undefined });
  };

  const getStatusBreakdown = () => {
    const breakdown: Record<OrderStatus, number> = {
      pending: 0,
      confirmed: 0,
      shipped: 0,
      delivered: 0,
      cancelled: 0,
      returned: 0,
      partial_delivered: 0,
      abandoned: 0,
    };
    selectedOrders.forEach((order) => {
      breakdown[order.status]++;
    });
    return Object.entries(breakdown).filter(([, count]) => count > 0);
  };

  const statusBreakdown = getStatusBreakdown();
  const bulkStatuses = ORDER_STATUSES.filter((st) => st !== 'cancelled' || !LIFECYCLE_3C_ENABLED);
  const eligible = targetStatus
    ? selectedOrders.filter((o) => transitionError(o as unknown as TransitionOrder, targetStatus, { lifecycle: LIFECYCLE_3C_ENABLED }) === null)
    : [];
  const hasCancelledOrders = selectedOrders.some((o) => o.status === 'cancelled');
  const hasDeliveredOrders = selectedOrders.some((o) => o.status === 'delivered');

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="sm:max-w-md">
        <DialogHeader>
          <DialogTitle className="flex items-center gap-2">
            <RefreshCw className="h-5 w-5" />
            Bulk Status Update
          </DialogTitle>
          <DialogDescription>
            Change the status of {selectedOrders.length} selected order(s)
          </DialogDescription>
        </DialogHeader>

        <div className="space-y-4 py-4">
          {/* Current status breakdown */}
          <div>
            <p className="text-sm font-medium mb-2">Current Status Breakdown:</p>
            <div className="flex flex-wrap gap-2">
              {statusBreakdown.map(([status, count]) => (
                <Badge
                  key={status}
                  className={statusColors[status as OrderStatus]}
                >
                  {STATUS_LABELS[status as OrderStatus] || status}: {count}
                </Badge>
              ))}
            </div>
          </div>

          {/* Warning for cancelled/delivered orders */}
          {(hasCancelledOrders || hasDeliveredOrders) && (
            <div className="flex items-start gap-2 p-3 bg-yellow-50 rounded-lg border border-yellow-200">
              <AlertTriangle className="h-5 w-5 text-yellow-600 mt-0.5" />
              <div className="text-sm">
                <p className="font-medium text-yellow-800">Warning</p>
                <p className="text-yellow-700">
                  {hasCancelledOrders && 'Changing cancelled orders may affect stock levels. '}
                  {hasDeliveredOrders && 'Delivered orders will have payment status changed if reverted.'}
                </p>
              </div>
            </div>
          )}

          {/* Target status selector */}
          <div>
            <p className="text-sm font-medium mb-2">New Status:</p>
            <Select
              value={targetStatus}
              onValueChange={(val) => setTargetStatus(val as OrderStatus)}
            >
              <SelectTrigger>
                <SelectValue placeholder="Select target status" />
              </SelectTrigger>
              <SelectContent>
                {bulkStatuses.map((status) => (
                  <SelectItem key={status} value={status} className="capitalize">
                    <div className="flex items-center gap-2">
                      <div
                        className={`w-2 h-2 rounded-full ${statusColors[status].split(' ')[0]}`}
                      />
                      {STATUS_LABELS[status]}
                    </div>
                  </SelectItem>
                ))}
              </SelectContent>
            </Select>
          </div>

          {targetStatus === 'cancelled' && (
            <div>
              <p className="text-sm font-medium mb-2">Why are they cancelled?</p>
              <Select value={cancelReason} onValueChange={setCancelReason}>
                <SelectTrigger aria-label="Cancel reason"><SelectValue placeholder="Select a reason" /></SelectTrigger>
                <SelectContent>
                  {CANCEL_REASONS.map((r) => <SelectItem key={r.value} value={r.value}>{r.label}</SelectItem>)}
                </SelectContent>
              </Select>
            </div>
          )}

          {/* Preview of changes */}
          {targetStatus && (
            <div className="flex items-center gap-2 p-3 bg-muted rounded-lg">
              <CheckCircle className="h-5 w-5 text-primary" />
              <p className="text-sm">
                {eligible.length} of {selectedOrders.length} order(s) can be marked as{' '}
                <Badge className={statusColors[targetStatus]}>{STATUS_LABELS[targetStatus]}</Badge>
                {eligible.length < selectedOrders.length && <span className="block text-xs text-muted-foreground">The rest are skipped: their current status does not allow this change.</span>}
              </p>
            </div>
          )}
        </div>

        <DialogFooter>
          <Button variant="outline" onClick={() => onOpenChange(false)}>
            Cancel
          </Button>
          <Button
            onClick={handleSubmit}
            disabled={!targetStatus || (targetStatus === 'cancelled' && !cancelReason) || eligible.length === 0 || updateStatusMutation.isPending}
          >
            {updateStatusMutation.isPending ? (
              <>
                <Loader2 className="h-4 w-4 mr-2 animate-spin" />
                Updating...
              </>
            ) : (
              'Update Status'
            )}
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
};

export default BulkStatusModal;
