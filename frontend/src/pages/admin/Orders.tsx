import { useCustomerExport } from '@/lib/dataExport';
import { orderPath } from '@/lib/adminPaths';
import { WORK_STAGES } from '@/lib/workStages';
import PhoneLink from '@/components/admin/PhoneLink';
import { canPurgeOrders, purgeBlock, PURGE_BLOCK_TEXT } from '@/lib/orderPurge';
import { useCourierListEvidence } from '@/hooks/useCourierListEvidence';
import { useDeliveredTodayIds } from '@/hooks/useDashboardToday';
import { LIFECYCLE_3C_ENABLED } from '@/lib/lifecycleFeature';
import { bookingToast, cancelOrderWithReason, type BookingResponse } from '@/lib/lifecycleActions';
import CancelReasonDialog from '@/components/admin/orders/CancelReasonDialog';
import CancelOrderDialog from '@/components/admin/orders/CancelOrderDialog';
import { COURIER_OPS_ENABLED, FOLLOW_UP_ENABLED } from '@/lib/lifecycleFeature';
import OrderStatusCell from '@/components/admin/orders/OrderStatusCell';
import { applyStatusChange, canReceiveReturn, type StatusAction, type TransitionOrder, type Status } from '@/lib/orderTransitions';
import { markOrderPacked } from '@/lib/lifecycleActions';
import { usePermissions } from '@/hooks/usePermissions';
import { customerNote, isRecoveryMetadata } from "@/lib/orderNotes";
import { useState, useEffect, useMemo } from 'react';
import { useNavigate, useSearchParams } from 'react-router-dom';
import { useQuery, useInfiniteQuery, useMutation, useQueryClient } from '@tanstack/react-query';
import { useAuth } from '@/contexts/AuthContext';
import { orderChunkRange, nextOrderChunk, orderDisplayPage, ORDER_CHUNK_SIZE } from '@/lib/orderLoading';
import { Skeleton } from '@/components/ui/skeleton';
import { ORDER_SUMMARY_BATCH, ORDER_SUMMARY_COLUMNS, countOrders, matchesActiveOrderFilters, type OrderSummaryRow } from '@/lib/orderSummary';
import { supabase } from '@/integrations/supabase/client';
import { refreshTracking } from '@/lib/courierOps';
import { logActivity } from '@/lib/activityLogger';
import AdminLayout from '@/components/admin/AdminLayout';
import LandingBadge from '@/components/admin/orders/LandingBadge';
import SourceBadge from '@/components/admin/orders/SourceBadge';
import { CHANNEL_LABEL, SOURCE_FILTER_CHANNELS } from '@/lib/orderSource';
import OrderLockBadge from '@/components/admin/orders/OrderLockBadge';
import OrderRowTeam from '@/components/admin/orders/OrderRowTeam';
import RiskBadge from '@/components/admin/orders/RiskBadge';
import { useOrderRisk } from '@/lib/orderRisk';
import PriorityBadge, { CallBackBadge } from '@/components/admin/orders/PriorityBadge';
import StatusNoteDialog from '@/components/admin/orders/StatusNoteDialog';
import { useAssignOrders, useIsOrderBoss, useOrderTeamSettings, useTeamMembers } from '@/hooks/useOrderTeam';
import { overdueCount } from '@/lib/orderTeam';
import { historyByPhone, incompletePriority, sortByPriority } from '@/lib/recoveryPriority';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Badge } from '@/components/ui/badge';
import { Tooltip, TooltipContent, TooltipProvider, TooltipTrigger } from '@/components/ui/tooltip';
import { Checkbox } from '@/components/ui/checkbox';
import { Calendar } from '@/components/ui/calendar';
import { Tabs, TabsContent } from '@/components/ui/tabs';
import {
  Popover,
  PopoverContent,
  PopoverTrigger,
} from '@/components/ui/popover';
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from '@/components/ui/table';
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from '@/components/ui/select';
import {
  Dialog,
  DialogContent,
  DialogHeader,
  DialogTitle,
} from '@/components/ui/dialog';
import {
  AlertDialog,
  AlertDialogAction,
  AlertDialogCancel,
  AlertDialogContent,
  AlertDialogDescription,
  AlertDialogFooter,
  AlertDialogHeader,
  AlertDialogTitle,
} from '@/components/ui/alert-dialog';
import { useToast } from '@/hooks/use-toast';
import { useSendOrderNotification } from '@/hooks/useSmsNotification';
import { Search, Eye, AlertTriangle, Loader2, Truck, X, RefreshCw, Plus, Download, CalendarIcon, CreditCard, Check, Send, Trash2, RotateCcw, PhoneCall, Clock, Unlock, TrendingUp, MessageCircle, Printer } from 'lucide-react';
import { format, subDays, startOfMonth, startOfDay, endOfDay } from '@/lib/bdDate';
import { cn, getPublicOrigin } from '@/lib/utils';
import { Order, OrderStatus, AdvancePaymentStatus } from '@/types/database';
import OrderDetails from '@/components/admin/OrderDetails';
import BulkShippingModal from '@/components/admin/BulkShippingModal';
import BulkStatusModal from '@/components/admin/BulkStatusModal';
import CreateOrderModal from '@/components/admin/CreateOrderModal';
import FollowUpDialog from '@/components/admin/orders/FollowUpDialog';
import { undoDelivery, clearFollowUp } from '@/lib/followUp';
import CustomerCourierRating from '@/components/admin/CustomerCourierRating';
import ReturningCustomerBadge from '@/components/admin/orders/ReturningCustomerBadge';
import { phoneKey, useCustomerHistory } from '@/lib/customerLookup';
import CourierRatingSummary from '@/components/admin/CourierRatingSummary';
import { useAutoCourierRatings } from '@/hooks/useAutoCourierRatings';
import OrderActionsMenu from '@/components/admin/orders/OrderActionsMenu';
import OrderQuickEdit from '@/components/admin/orders/OrderQuickEdit';
import LabelPrintDialog from '@/components/admin/orders/LabelPrintDialog';
import ConsignmentLine from '@/components/admin/orders/ConsignmentLine';
import { openPrintWindow } from '@/lib/printWindow';
import { printOrderInvoice } from '@/lib/invoicePrint';
import { useSiteInfo } from '@/hooks/useSettings';
import OrderMoneyCell, { OrdersMoneySummary } from '@/components/admin/orders/OrderMoneyCell';
import { useOrdersFinance } from '@/hooks/useFinance';
import OrderProductSummary from '@/components/admin/OrderProductSummary';
import { productsForOrder, type OrderProductPreview } from '@/lib/adminOrderProducts';
import { COURIER_CACHE_COLUMNS, courierPhone } from '@/lib/adminCourier';
import { runCourierSyncBatches, type SyncProgress } from '@/lib/courierSyncBatches';
import { checkCourierStatusAfterBooking } from '@/lib/courierCheckAfterBooking';
import ShippingConfirmModal from '@/components/admin/ShippingConfirmModal';
import OrderCardView from '@/components/admin/OrderCardView';
import WhatsAppInvoiceModal from '@/components/admin/WhatsAppInvoiceModal';
import { useIsMobile } from '@/hooks/use-mobile';
import { ALL_ORDER_STATUSES, DEFAULT_SMS_NOTIFY_STATUSES } from '@/lib/orderLifecycle';
import { visibleTrash } from '@/lib/mergedDrafts';
import { BACKEND_URL } from '@/integrations/supabase/backend';

const ORDER_STATUSES: OrderStatus[] = ALL_ORDER_STATUSES;
const ADVANCE_PAYMENT_STATUSES: AdvancePaymentStatus[] = ['not_required', 'pending', 'paid', 'failed'];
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

const advancePaymentStatusColors: Record<AdvancePaymentStatus, string> = {
  not_required: 'bg-gray-100 text-gray-600',
  pending: 'bg-orange-100 text-orange-800',
  paid: 'bg-green-100 text-green-800',
  failed: 'bg-red-100 text-red-800',
};

const advancePaymentStatusLabels: Record<AdvancePaymentStatus, string> = {
  not_required: 'Not Required',
  pending: 'Pending',
  paid: 'Paid',
  failed: 'Failed',
};

const Orders = () => {
  const { user } = useAuth();
  const { hasPermission, isSuperAdmin, userRoles } = usePermissions();
  const canPurge = canPurgeOrders(userRoles);
  const statusCtx = { lifecycle: LIFECYCLE_3C_ENABLED, courierOps: LIFECYCLE_3C_ENABLED && COURIER_OPS_ENABLED, canEdit: isSuperAdmin || hasPermission('orders.edit'), followUp: FOLLOW_UP_ENABLED, canUndoDelivery: isSuperAdmin || userRoles.includes('admin') };
  const [followUpOrder, setFollowUpOrder] = useState<Order | null>(null);
  const [busyOrderIds, setBusyOrderIds] = useState<Set<string>>(new Set());
  const setBusy = (id: string, on: boolean) => setBusyOrderIds((prev) => { const n = new Set(prev); if (on) n.add(id); else n.delete(id); return n; });
  const [displayPage, setDisplayPage] = useState(0);
  const isMobile = useIsMobile();
  const [searchParams, setSearchParams] = useSearchParams();
  const navigate = useNavigate();
  const [search, setSearch] = useState('');
  const [statusFilter, setStatusFilter] = useState<string>('all');
  const [stageFilter, setStageFilter] = useState<string>(() => {
    const st = searchParams.get('stage');
    return st && WORK_STAGES.some((w) => w.key === st) ? st : 'all';
  });
  const [advancePaymentFilter, setAdvancePaymentFilter] = useState<string>('all');
  const [sourceFilter, setSourceFilter] = useState<string>('all');
  const [assigneeFilter, setAssigneeFilter] = useState<string>('all');
  const [startDate, setStartDate] = useState<Date | undefined>(undefined);
  const [endDate, setEndDate] = useState<Date | undefined>(undefined);
  // Full order page; the old pop-up is gone.
  const openOrder = (o: { id: string; order_number?: string | null } | null) => { if (o) navigate(orderPath(o)); };
  const [selectedOrderIds, setSelectedOrderIds] = useState<Set<string>>(new Set());
  const [bulkShippingOpen, setBulkShippingOpen] = useState(false);
  const [bulkStatusOpen, setBulkStatusOpen] = useState(false);
  const [createOrderOpen, setCreateOrderOpen] = useState(false);
  const [confirmPaymentOrder, setConfirmPaymentOrder] = useState<Order | null>(null);
  const [deleteOrderId, setDeleteOrderId] = useState<string | null>(null);
  const [quickEditOrder, setQuickEditOrder] = useState<Order | null>(null);
  const [labelOrders, setLabelOrders] = useState<Order[] | null>(null);
  const [bulkDeleteOpen, setBulkDeleteOpen] = useState(false);
  const [resendingRetryLink, setResendingRetryLink] = useState<string | null>(null);
  const [activeTab, setActiveTab] = useState(() => {
    const t = searchParams.get('tab');
    return t === 'abandoned' || t === 'trash' ? t : 'active';
  });
  const [selectedDeletedOrderIds, setSelectedDeletedOrderIds] = useState<Set<string>>(new Set());
  const [bulkPermanentDeleteOpen, setBulkPermanentDeleteOpen] = useState(false);
  const [resettingLimitPhone, setResettingLimitPhone] = useState<string | null>(null);
  const [ratingDetailPhone, setRatingDetailPhone] = useState<string | null>(null);
  const [confirmingAbandonedId, setConfirmingAbandonedId] = useState<string | null>(null);
  const [shippingConfirmOrder, setShippingConfirmOrder] = useState<Order | null>(null);
  const [whatsappOrder, setWhatsappOrder] = useState<Order | null>(null);
  const { toast } = useToast();
  const { data: siteInfo } = useSiteInfo();
  // Invoice from the list: open the window in the click, fill it after the items load (pop-up blockers).
  const printInvoiceFor = (order: Order) => {
    const w = openPrintWindow(`Invoice - ${order.order_number}`);
    if (!w) { toast({ title: 'Allow pop-ups for this site to print', variant: 'destructive' }); return; }
    printOrderInvoice(w, order, siteInfo as never).catch((e: Error) => { w.close(); toast({ title: 'Could not make the invoice', description: e.message, variant: 'destructive' }); });
  };
  const queryClient = useQueryClient();
  const sendNotification = useSendOrderNotification();

  // Reset order limit for a customer (cleanup abandoned data)
  const resetOrderLimit = async (phone: string) => {
    setResettingLimitPhone(phone);
    try {
      const { error } = await supabase.functions.invoke('abandoned-checkout', {
        body: { action: 'cleanup', phone },
      });
      if (error) throw error;
      queryClient.invalidateQueries({ queryKey: ['admin-orders'] });
      queryClient.invalidateQueries({ queryKey: ['admin-dashboard-summary'] });
      toast({ title: 'Limit reset', description: `${phone} can place a new order now` });
    } catch (err: any) {
      toast({ title: 'Reset failed', description: err.message, variant: 'destructive' });
    } finally {
      setResettingLimitPhone(null);
    }
  };

  // Confirm abandoned order with order_items creation and stock reduction
  const confirmAbandonedOrder = async (order: Order) => {
    setConfirmingAbandonedId(order.id);
    try {
      // One automatic retry on a network drop (e.g. weak mobile signal).
      // Safe: the confirm function is idempotent.
      let res = await supabase.rpc('confirm_incomplete_order', { _order_id: order.id });
      if (res.error && /fetch|network/i.test(res.error.message || '')) {
        await new Promise((r) => setTimeout(r, 1500));
        res = await supabase.rpc('confirm_incomplete_order', { _order_id: order.id });
      }
      const { data, error } = res;
      if (error && /fetch|network/i.test(error.message || '')) {
        throw new Error('Internet connection problem — check your connection and tap Confirm again.');
      }
      if (error) throw error;
      const result = data as { success?: boolean; idempotent?: boolean };
      if (!result?.success) throw new Error('Confirmation was not completed');
      await Promise.all([
        queryClient.invalidateQueries({ queryKey: ['admin-orders'] }),
        queryClient.invalidateQueries({ queryKey: ['admin-dashboard-summary'] }),
      ]);
      toast({ title: 'Order confirmed', description: order.order_number });
      if (!result.idempotent) {
        sendNotification.mutate({ order_id: order.id, new_status: 'confirmed' });
      }
    } catch (err: any) {
      toast({ title: 'Confirmation failed', description: err.message, variant: 'destructive' });
    } finally {
      setConfirmingAbandonedId(null);
    }
  };

  const resendRetryLinkMutation = useMutation({
    mutationFn: async (order: Order) => {
      const baseUrl = getPublicOrigin();
      const retryUrl = `${baseUrl}/checkout`;
      
      const { data, error } = await supabase.functions.invoke('uddoktapay', {
        body: {
          action: 'mark_failed',
          order_id: order.id,
          retry_url: retryUrl,
        },
      });
      
      if (error) throw error;
      return { order, data };
    },
    onSuccess: (result) => {
      toast({
        title: 'Retry Link Sent',
        description: `Payment retry SMS sent to ${result.order.customer_phone}`,
      });
    },
    onError: (error) => {
      toast({
        title: 'Failed to send',
        description: error.message,
        variant: 'destructive',
      });
    },
    onSettled: () => {
      setResendingRetryLink(null);
    },
  });

  // Filters from the URL (dashboard cards, sidebar sub-menus, the top-bar search).
  // status / advance_payment / q are one-off: applied, then removed from the address.
  // stage / tab stay in the address and follow the page (below), so the sidebar shows the open queue.
  useEffect(() => {
    const advancePayment = searchParams.get('advance_payment');
    const status = searchParams.get('status');
    const stage = searchParams.get('stage');
    const tab = searchParams.get('tab');
    const q = searchParams.get('q');
    const create = searchParams.get('create') === '1';
    if (create) setCreateOrderOpen(true);

    if (advancePayment && ADVANCE_PAYMENT_STATUSES.includes(advancePayment as AdvancePaymentStatus)) {
      setAdvancePaymentFilter(advancePayment);
    }
    if (status && ORDER_STATUSES.includes(status as OrderStatus)) {
      setStatusFilter(status);
    }
    if (q !== null) setSearch(q);
    // The address decides the view: /admin/orders (no ?tab) is the active list, so leaving Incomplete or Trash
    // through the sidebar or browser history switches back without a reload.
    setActiveTab(tab && ['active', 'abandoned', 'trash'].includes(tab) ? tab : 'active');
    setStageFilter(stage && WORK_STAGES.some((s) => s.key === stage) ? stage : 'all');

    if (advancePayment || status || q !== null || create) {
      const keep = new URLSearchParams(searchParams);
      ['advance_payment', 'status', 'q', 'create'].forEach((k) => keep.delete(k));
      setSearchParams(keep, { replace: true });
    }
  }, [searchParams]);

  // Keep ?stage / ?tab in step with the queue buttons and tabs on the page.
  useEffect(() => {
    const want = new URLSearchParams();
    if (activeTab !== 'active') want.set('tab', activeTab);
    else if (stageFilter !== 'all') want.set('stage', stageFilter);
    const now = new URLSearchParams();
    if (searchParams.get('tab')) now.set('tab', searchParams.get('tab')!);
    else if (searchParams.get('stage')) now.set('stage', searchParams.get('stage')!);
    if (want.toString() !== now.toString() && !searchParams.get('q') && !searchParams.get('status') && !searchParams.get('advance_payment') && !searchParams.get('create')) {
      setSearchParams(want, { replace: true });
    }
  }, [activeTab, stageFilter]);

  const { data: orderPages, error: ordersError, refetch: refetchOrders,
    hasNextPage, fetchNextPage, isFetching, isFetchNextPageError } = useInfiniteQuery({
    queryKey: ['admin-orders', user?.id, 'chunks'],
    initialPageParam: 0,
    queryFn: async ({ pageParam, signal }) => {
      const { from, to } = orderChunkRange(pageParam);
      const { data, error } = await supabase
        .from('orders')
        .select('*')
        .eq('is_deleted', false)
        .order('created_at', { ascending: false })
        .order('id', { ascending: false })
        .range(from, to)
        .abortSignal(signal);

      if (error) throw error;
      return data as Order[];
    },
    getNextPageParam: (lastPage: Order[], pages: Order[][]) => nextOrderChunk(lastPage, pages),
    enabled: !!user,
    staleTime: 30_000,
    refetchOnMount: true,
    refetchOnWindowFocus: true,
  });
  const orders = useMemo(() => orderPages?.pages.flat(), [orderPages]);
  // Show the first chunk immediately; fetch history sequentially, never in a
  // burst. Keep complete history for existing filters, counts and CSV export.
  useEffect(() => {
    if (!hasNextPage || isFetching || isFetchNextPageError) return;
    const timer = setTimeout(() => { void fetchNextPage(); }, 400);
    return () => clearTimeout(timer);
  }, [hasNextPage, isFetching, isFetchNextPageError, fetchNextPage]);

  // Light columns for every live order: exact counters from the first paint,
  // so they never step through "50+ → 100+ → 115" while rows keep loading.
  const { data: orderSummary, error: summaryError } = useQuery({
    queryKey: ['admin-orders', user?.id, 'summary'],
    queryFn: async ({ signal }) => {
      const rows: OrderSummaryRow[] = [];
      for (let from = 0; ; from += ORDER_SUMMARY_BATCH) {
        const { data, error } = await supabase
          .from('orders')
          .select(ORDER_SUMMARY_COLUMNS)
          .eq('is_deleted', false)
          .order('created_at', { ascending: false })
          .order('id', { ascending: false })
          .range(from, from + ORDER_SUMMARY_BATCH - 1)
          .abortSignal(signal);
        if (error) throw error;
        rows.push(...(data as unknown as OrderSummaryRow[]));
        if (!data || data.length < ORDER_SUMMARY_BATCH) return rows;
      }
    },
    enabled: !!user,
    staleTime: 30_000,
    refetchOnMount: true,
    refetchOnWindowFocus: true,
  });

  const { data: trashedOrders = [], isLoading: isLoadingDeleted, isFetched: trashFetched } = useQuery({
    queryKey: ['admin-orders-deleted', user?.id],
    queryFn: async () => {
      const { data, error } = await supabase
        .from('orders')
        .select('*')
        .eq('is_deleted', true)
        .order('deleted_at', { ascending: false });

      if (error) throw error;
      return data as Order[];
    },
    enabled: !!user,
    staleTime: 30_000,
    refetchOnMount: true,
  });

  // Incomplete drafts auto-archived when the same customer placed the real
  // order are duplicates of that order, not trashed orders.
  const deletedOrders = useMemo(
    () => visibleTrash(trashedOrders, orderSummary ?? orders ?? []),
    [trashedOrders, orderSummary, orders],
  );
  const purgeSummary = useMemo(() => {
    const chosen = deletedOrders.filter((o) => selectedDeletedOrderIds.has(o.id));
    const blocked = chosen.flatMap((o) => { const block = purgeBlock(o); return block ? [{ id: o.id, number: o.order_number, block }] : []; });
    const ids = chosen.filter((o) => !purgeBlock(o)).map((o) => o.id);
    return { ids, ok: ids.length, blocked };
  }, [deletedOrders, selectedDeletedOrderIds]);

  // Show the table as soon as the first rows arrive; counts, trash and
  // ratings fill in on their own and never hold the table behind a skeleton.
  const pageReady = !!orders || !!ordersError;
  const showSkeleton = !pageReady;

  const updateStatusMutation = useMutation({
    mutationFn: async ({ id, status, reason, note }: { id: string; status: OrderStatus; reason?: string; note?: string }) => {
      // Compare-and-set against the status staff saw; the server guard re-validates the move.
      let current = (orders ?? []).find((o) => o.id === id) as unknown as TransitionOrder | undefined;
      if (!current) {
        const { data, error } = await supabase.from('orders').select('id,status,booking_status,consignment_id,courier_id,tracking_code').eq('id', id).single();
        if (error) throw error;
        current = data as unknown as TransitionOrder;
      }
      await applyStatusChange({
        update: async (oid, from, to) => {
          const patch = { status: to as OrderStatus, ...(to === 'cancelled' && reason ? { cancel_reason: reason, cancel_note: note || null } : {}) };
          const { data, error } = await supabase.from('orders').update(patch as never).eq('id', oid).eq('status', from as OrderStatus).select('id');
          return { rows: data?.length ?? 0, error };
        },
      }, current, status as Status, { lifecycle: LIFECYCLE_3C_ENABLED });
      return { id, status };
    },
    onMutate: ({ id }) => setBusy(id, true),
    onSettled: (_d, _e, v) => setBusy(v.id, false),
    onSuccess: (data) => {
      queryClient.invalidateQueries({ queryKey: ['admin-orders'] });
      queryClient.invalidateQueries({ queryKey: ['admin-dashboard-summary'] });
      toast({ title: 'Order status updated' });
      logActivity({ action: 'status_change', entityType: 'order', entityId: data.id, details: { status: data.status } });
      

      // Send SMS notification for status change
      if ((SMS_TRIGGER_STATUSES as string[]).includes(data.status)) {
        sendNotification.mutate({
          order_id: data.id,
          new_status: data.status,
        });
      }
    },
    onError: (error) => {
      queryClient.invalidateQueries({ queryKey: ['admin-orders'] });
      toast({ title: 'Status not changed', description: error.message, variant: 'destructive' });
    },
  });

  // Phase 3C-A: cancellations go through the reason-recording server action.
  const [cancelTarget, setCancelTarget] = useState<{ id: string; booked: boolean } | null>(null);
  // Every cancellation records why (see CancelReasonDialog).
  const [reasonCancelId, setReasonCancelId] = useState<string | null>(null);
  const cancelWithReason = useMutation({
    mutationFn: async ({ id, reason, courierCancelled }: { id: string; reason: string; courierCancelled: boolean }) => {
      await cancelOrderWithReason(id, reason, courierCancelled);
      return id;
    },
    onSuccess: (id) => {
      setCancelTarget(null);
      queryClient.invalidateQueries({ queryKey: ['admin-orders'] });
      queryClient.invalidateQueries({ queryKey: ['admin-dashboard-summary'] });
      toast({ title: 'Order cancelled' });
      logActivity({ action: 'status_change', entityType: 'order', entityId: id, details: { status: 'cancelled' } });
      sendNotification.mutate({ order_id: id, new_status: 'cancelled' });
    },
    onError: (e: Error) => toast({ title: 'Not cancelled', description: e.message, variant: 'destructive' }),
  });
  const runOrderTask = async (id: string, fn: () => Promise<unknown>, ok: string) => {
    if (busyOrderIds.has(id)) return;
    setBusy(id, true);
    try {
      await fn();
      toast({ title: ok });
    } catch (e) {
      toast({ title: 'Action failed', description: e instanceof Error ? e.message : 'Please try again', variant: 'destructive' });
    } finally {
      setBusy(id, false);
      queryClient.invalidateQueries({ queryKey: ['admin-orders'] });
    }
  };
  // Moving an order backwards needs a written reason when the order team setting says so.
  const [backNote, setBackNote] = useState<null | { id: string; title: string; run: () => void }>(null);
  const withBackNote = (id: string, title: string, run: () => void) => {
    if (teamSettings.requireNoteOnBack) setBackNote({ id, title, run }); else run();
  };
  const handleStatusAction = (order: TransitionOrder, action: StatusAction) => {
    if (busyOrderIds.has(order.id)) return;
    const full = (orders ?? []).find((o) => o.id === order.id) ?? null;
    switch (action.key) {
      case 'follow_up':
        if (!LIFECYCLE_3C_ENABLED) { if (full) setFollowUpOrder(full); return; }
        if (full) openOrder(full);
        return;
      case 'back_to_new':
        withBackNote(order.id, 'Move back to New', () => runOrderTask(order.id, () => clearFollowUp(order.id), 'Moved back to New'));
        return;
      case 'undo_delivery':
        withBackNote(order.id, 'Undo delivery', () => runOrderTask(order.id, () => undoDelivery(order.id), 'Delivery undone — back to its status before delivery'));
        return;
      case 'resolve_booking': case 'record_return': case 'inspect_return': case 'receive_return':
        if (full) openOrder(full);
        return;
      case 'book':
        if (full) setShippingConfirmOrder(full);
        return;
      case 'prepare':
        runOrderTask(order.id, () => markOrderPacked(order.id), 'Marked packed — ready to book');
        return;
      case 'refresh':
        // Shared handler: an overloaded server (HTTP 546) becomes a clear retry message, never a crash.
        runOrderTask(order.id, () => refreshTracking(order.id), 'Courier status checked');
        return;
      default:
        if (action.to) requestStatusChange({ id: order.id, status: action.to as OrderStatus });
    }
  };
  const requestStatusChange = ({ id, status }: { id: string; status: OrderStatus }) => {
    if (LIFECYCLE_3C_ENABLED && status === 'cancelled') {
      const o = (orders ?? []).find((x) => x.id === id);
      setCancelTarget({ id, booked: !!o && (o.booking_status === 'booked' || !!o.consignment_id) });
      return;
    }
    if (status === 'cancelled') { setReasonCancelId(id); return; }
    updateStatusMutation.mutate({ id, status });
  };

  const [syncProgress, setSyncProgress] = useState<SyncProgress | null>(null);
  const syncDeliveryStatus = useMutation({
    mutationFn: async () => {
      const ids = (orders ?? [])
        // Shipped/partial parcels for status, plus parcels coming back (return list / receipt).
        .filter((o) => o.consignment_id && (!['delivered', 'returned', 'cancelled'].includes(o.status) || canReceiveReturn(o as never)))
        .map((o) => o.id);
      const p = await runCourierSyncBatches(ids,
        (order_ids) => supabase.functions.invoke('sync-courier-status', { body: { order_ids } }) as never,
        setSyncProgress);
      queryClient.invalidateQueries({ queryKey: ['admin-orders'] });
      const sum = (k: 'checked' | 'updated' | 'errors') => p.batches.reduce((n, b) => n + b[k], 0);
      if (p.stoppedReason) throw new Error(`${p.stoppedReason} (${sum('checked')} of ${p.totalOrders} checked)`);
      return { checked: sum('checked'), updated: sum('updated'), errors: Array(sum('errors')) };
    },
    onSuccess: (data) => {
      queryClient.invalidateQueries({ queryKey: ['admin-orders'] });
      queryClient.invalidateQueries({ queryKey: ['admin-dashboard-summary'] });
      toast({
        title: 'Sync complete',
        description: `${data.updated} updated of ${data.checked} checked${data.errors?.length ? ` (${data.errors.length} errors)` : ''}`,
      });
    },
    onError: (error: Error) => {
      toast({ title: 'Sync failed', description: error.message, variant: 'destructive' });
    },
  });

  const confirmAdvancePaymentMutation = useMutation({
    mutationFn: async (order: Order) => {
      const transactionId = `MANUAL-${Date.now()}`;
      
      const updates: { advance_payment_status: string; payment_transaction_id: string; status?: string } = {
        advance_payment_status: 'paid',
        payment_transaction_id: transactionId,
      };
      
      // Auto-confirm if pending
      if (order.status === 'pending') {
        updates.status = 'confirmed';
      }
      
      const { error } = await supabase
        .from('orders')
        .update(updates)
        .eq('id', order.id);
      
      if (error) throw error;
      return { order, newStatus: updates.status as OrderStatus | undefined };
    },
    onSuccess: (data) => {
      queryClient.invalidateQueries({ queryKey: ['admin-orders'] });
      queryClient.invalidateQueries({ queryKey: ['admin-dashboard-summary'] });
      toast({ 
        title: 'Payment Confirmed', 
        description: `Advance payment for ${data.order.order_number} marked as paid` 
      });
      
      // Fire Facebook Purchase event if order was confirmed
      if (data.newStatus === 'confirmed') {

        sendNotification.mutate({
          order_id: data.order.id,
          new_status: 'confirmed',
        });
      }
    },
    onError: (error) => {
      toast({ title: 'Error', description: error.message, variant: 'destructive' });
    },
  });

  const deleteOrderMutation = useMutation({
    mutationFn: async (orderId: string) => {
      const { error } = await supabase
        .from('orders')
        .update({ is_deleted: true, deleted_at: new Date().toISOString() })
        .eq('id', orderId);
      if (error) throw error;
    },
    onSuccess: (_, orderId) => {
      queryClient.invalidateQueries({ queryKey: ['admin-orders'] });
      queryClient.invalidateQueries({ queryKey: ['admin-dashboard-summary'] });
      toast({ title: 'Order deleted' });
      setDeleteOrderId(null);
      logActivity({ action: 'delete', entityType: 'order', entityId: orderId });
    },
    onError: (error) => {
      toast({ title: 'Error', description: error.message, variant: 'destructive' });
    },
  });

  const bulkDeleteMutation = useMutation({
    mutationFn: async (orderIds: string[]) => {
      const { error } = await supabase
        .from('orders')
        .update({ is_deleted: true, deleted_at: new Date().toISOString() })
        .in('id', orderIds);
      if (error) throw error;
    },
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ['admin-orders'] });
      queryClient.invalidateQueries({ queryKey: ['admin-dashboard-summary'] });
      toast({ title: `${selectedOrderIds.size} orders deleted` });
      setBulkDeleteOpen(false);
      clearSelection();
    },
    onError: (error) => {
      toast({ title: 'Error', description: error.message, variant: 'destructive' });
    },
  });

  const restoreOrderMutation = useMutation({
    mutationFn: async (orderId: string) => {
      const { error } = await supabase
        .from('orders')
        .update({ is_deleted: false, deleted_at: null })
        .eq('id', orderId);
      if (error) throw error;
    },
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ['admin-orders'] });
      queryClient.invalidateQueries({ queryKey: ['admin-orders-deleted'] });
      queryClient.invalidateQueries({ queryKey: ['admin-dashboard-summary'] });
      toast({ title: 'Order restored' });
    },
    onError: (error) => {
      toast({ title: 'Error', description: error.message, variant: 'destructive' });
    },
  });

  const [permanentDeleteOrderId, setPermanentDeleteOrderId] = useState<string | null>(null);

  // Orders are never removed from the database (the server refuses it): "delete" moves an order to Trash,
  // where it can be restored. Its items, SMS log and payments stay with it.
  const permanentDeleteOrderMutation = useMutation({
    mutationFn: async (orderId: string) => {
      const { error } = await supabase
        .from('orders')
        .update({ is_deleted: true, deleted_at: new Date().toISOString() })
        .eq('id', orderId);
      if (error) throw error;
    },
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ['admin-orders'] });
      queryClient.invalidateQueries({ queryKey: ['admin-orders-deleted'] });
      queryClient.invalidateQueries({ queryKey: ['admin-dashboard-summary'] });
      toast({ title: 'Order moved to Trash' });
      setPermanentDeleteOrderId(null);
    },
    onError: (error) => {
      toast({ title: 'Error', description: error.message, variant: 'destructive' });
    },
  });

  // Trash → delete for good: only orders the courier never picked up (the server checks every one again).
  const bulkPermanentDeleteOrderMutation = useMutation({
    mutationFn: async (orderIds: string[]) => {
      const { data, error } = await supabase.rpc('admin_purge_orders' as never, { _order_ids: orderIds } as never);
      if (error) throw error;
      return data as unknown as { deleted: { id: string; order_number: string | null; stock_returned: number }[]; skipped: { id: string; reason: string }[] };
    },
    onSuccess: (res) => {
      setBulkPermanentDeleteOpen(false);
      setSelectedDeletedOrderIds(new Set());
      queryClient.invalidateQueries({ queryKey: ['admin-orders-deleted'] });
      queryClient.invalidateQueries({ queryKey: ['admin-dashboard-summary'] });
      const units = res.deleted.reduce((n, d) => n + (d.stock_returned || 0), 0);
      toast({
        title: `${res.deleted.length} orders deleted for good`,
        description: [units > 0 ? `${units} products went back to stock.` : '', res.skipped.length > 0 ? `${res.skipped.length} could not be deleted (kept by the rules).` : ''].filter(Boolean).join(' ') || undefined,
      });
    },
    onError: (error) => {
      toast({ title: 'Not deleted', description: error.message, variant: 'destructive' });
      setBulkPermanentDeleteOpen(false);
    },
  });

  const toggleDeletedOrderSelection = (orderId: string) => {
    const newSelected = new Set(selectedDeletedOrderIds);
    if (newSelected.has(orderId)) {
      newSelected.delete(orderId);
    } else {
      newSelected.add(orderId);
    }
    setSelectedDeletedOrderIds(newSelected);
  };

  const toggleSelectAllDeletedOrders = () => {
    if (selectedDeletedOrderIds.size === deletedOrders.length) {
      setSelectedDeletedOrderIds(new Set());
    } else {
      setSelectedDeletedOrderIds(new Set(deletedOrders.map(o => o.id)));
    }
  };

  // Only the complete light summary decides which shipped orders need courier
  // evidence: adding ids while history chunks load re-ran the joined read each time.
  const shipmentIdsKey = (orderSummary ?? []).filter(o => o.status === 'shipped').map(o => o.id).sort().join(',');
  const shipmentIds = useMemo(() => shipmentIdsKey ? shipmentIdsKey.split(',') : [], [shipmentIdsKey]);
  const courierEvidence = useCourierListEvidence(user?.id, shipmentIds);
  const { data: deliveredTodayIds } = useDeliveredTodayIds(user?.id);
  const deliveredTodaySet = useMemo(() => new Set(deliveredTodayIds ?? []), [deliveredTodayIds]);
  const withCourierStage = <T extends { id: string }>(row: T) => ({ ...row,
    courier_stage: courierEvidence.isError ? 'unknown' as const : courierEvidence.data?.get(row.id)?.stage,
    courier_note: !!courierEvidence.data?.get(row.id)?.note,
    delivered_today: deliveredTodaySet.has(row.id),
  });
  const orderFilters = { search, status: statusFilter, advancePayment: advancePaymentFilter, source: sourceFilter, assignee: assigneeFilter, me: user?.id, stage: stageFilter, start: startDate, end: endDate };
  const filteredOrders = orders?.filter((order) => matchesActiveOrderFilters(withCourierStage(order) as unknown as OrderSummaryRow, orderFilters));
  const orderCounts = orderSummary
    ? countOrders(orderSummary.map(withCourierStage), orderFilters)
    : orders ? countOrders(orders.map(withCourierStage) as unknown as Parameters<typeof countOrders>[0], orderFilters) : undefined;

  const [incompleteSort, setIncompleteSort] = useState<'newest' | 'priority'>('priority');
  const phoneHistory = useMemo(() => historyByPhone(orders ?? []), [orders]);
  const abandonedFiltered = orders?.filter((order) => order.status === 'abandoned' &&
    (!startDate || new Date(order.created_at) >= startOfDay(startDate)) &&
    (!endDate || new Date(order.created_at) <= endOfDay(endDate)) &&
    (!search || [order.order_number, order.customer_name, order.customer_phone].some(value => value?.toLowerCase().includes(search.toLowerCase())))) || [];
  const abandonedSorted = incompleteSort === 'priority' ? sortByPriority(abandonedFiltered as never[], phoneHistory) as typeof abandonedFiltered : abandonedFiltered;
  // Call-backs that are due go to the very top, the ones set for later go below the rest.
  const callBackRank = (o: { follow_up_at?: string | null }) => (!o.follow_up_at ? 1 : new Date(o.follow_up_at).getTime() <= Date.now() ? 0 : 2);
  const abandonedOrders = [...abandonedSorted].sort((a, b) => callBackRank(a) - callBackRank(b));
  const priorityOf = (o: { total: unknown; customer_name?: string | null; customer_address?: string | null; risk_score?: number | null; created_at: string; customer_phone: string }) =>
    incompletePriority({ ...o, total: Number(o.total) }, phoneHistory.get(o.customer_phone));
  const visibleCount = activeTab === 'abandoned' ? abandonedOrders.length : filteredOrders?.length ?? 0;
  const pageCount = Math.max(1, Math.ceil(visibleCount / ORDER_CHUNK_SIZE));
  const currentPage = Math.min(displayPage, pageCount - 1);
  const displayedOrders = orderDisplayPage(filteredOrders ?? [], currentPage);
  // Accounting staff see cost, courier charge, COD fee and profit per order (server-side, same rules as Accounting).
  const showProfit = isSuperAdmin || hasPermission('accounting.view');
  const { data: orderFinance, isLoading: orderFinanceLoading } = useOrdersFinance(displayedOrders.map((o) => o.id), showProfit && activeTab !== 'trash');
  const displayedAbandonedOrders = orderDisplayPage(abandonedOrders, currentPage);
  const visibleOrders = activeTab === 'abandoned' ? displayedAbandonedOrders : displayedOrders;
  const uniquePhones = useMemo(() => [...new Set(visibleOrders.map(o => courierPhone(o.customer_phone)))].sort(),
    [visibleOrders.map(o => o.customer_phone).join('|')]);
  const { data: fraudCache, isLoading: ratingsLoading, error: ratingsError } = useQuery({
    queryKey: ['fraud-cache-ratings', user?.id, uniquePhones],
    queryFn: async ({ signal }) => {
      const { data, error } = await supabase.from('fraud_check_cache').select(COURIER_CACHE_COLUMNS)
        .in('phone', uniquePhones).abortSignal(signal);
      if (error) throw error;
      return data;
    },
    enabled: !!user && activeTab !== 'trash' && uniquePhones.length > 0,
    staleTime: 30_000,
    // A rating can land in the cache a moment after the list shows (new / incomplete checkouts): keep looking for a
    // couple of minutes instead of waiting for a manual refresh.
    refetchInterval: (q) => ((q.state.data?.length ?? 0) < uniquePhones.length && q.state.dataUpdateCount < 12 ? 10_000 : false),
  });
  const ratingMap = new Map((fraudCache ?? []).map(row => [courierPhone(row.phone), row]));
  const { data: customerHistory } = useCustomerHistory(visibleOrders.map(o => o.customer_phone), !!user && activeTab !== 'trash');
  const historyOf = (phone: string) => customerHistory?.[phoneKey(phone) ?? ''];
  const { data: riskMap } = useOrderRisk(displayedOrders.map(o => o.id), !!user && activeTab !== 'trash' && activeTab !== 'abandoned');
  const autoRatingPending = useAutoCourierRatings({
    accountId: user?.id, phones: uniquePhones, cachedPhones: new Set(ratingMap.keys()),
    // Auto courier rating checks are off (owner request: reduce load); ratings show from cache or on manual check.
    ready: false,
  });
  const ratingLoadingFor = (phone: string) => ratingsLoading || autoRatingPending.has(courierPhone(phone));
  const visibleOrderIds = visibleOrders.map(o => o.id).sort();
  const { data: productMap, isLoading: productsLoading, error: productsError } = useQuery({
    queryKey: ['admin-order-products', user?.id, visibleOrders.map(o => [o.id, o.status, o.status === 'abandoned' || isRecoveryMetadata(o.notes) ? o.notes : null])],
    queryFn: async ({ signal }) => {
      const map = new Map<string, OrderProductPreview[]>();
      // One bounded joined read for the visible page, never one request per row.
      for (let from = 0; ; from += 1000) {
        const { data, error } = await supabase.from('order_items').select(`
          id,order_id,product_id,product_name,size,color,quantity,
          product:products(images:product_images(image_url,sort_order))
        `).in('order_id', visibleOrderIds).order('id')
          .order('sort_order', { referencedTable: 'product.images', ascending: true })
          .limit(1, { referencedTable: 'product.images' })
          .range(from, from + 999).abortSignal(signal);
        if (error) throw error;
        for (const row of data ?? []) {
          const item: OrderProductPreview = { ...row, image_url: row.product?.images?.[0]?.image_url ?? null };
          map.set(row.order_id, [...(map.get(row.order_id) ?? []), item]);
        }
        if (!data || data.length < 1000) break;
      }
      const draftProducts = visibleOrders.filter(o => (o.status === 'abandoned' || isRecoveryMetadata(o.notes)) && !map.has(o.id));
      const draftIds = [...new Set(draftProducts.flatMap(o => productsForOrder(o, map).map(i => i.product_id).filter((id): id is string => !!id && /^[0-9a-f-]{36}$/i.test(id))))];
      if (draftIds.length) {
        const { data, error } = await supabase.from('products').select('id,images:product_images(image_url,sort_order)')
          .in('id', draftIds).order('sort_order', { referencedTable: 'images', ascending: true })
          .limit(1, { referencedTable: 'images' }).abortSignal(signal);
        if (error) throw error;
        const images = new Map((data ?? []).map(p => [p.id, p.images?.[0]?.image_url ?? null]));
        for (const order of draftProducts) map.set(order.id, productsForOrder(order, map).map(item => ({
          ...item, image_url: item.image_url ?? (item.product_id ? images.get(item.product_id) ?? null : null),
        })));
      }
      return map;
    },
    enabled: !!user && activeTab !== 'trash' && visibleOrderIds.length > 0,
    staleTime: 30_000,
  });
  const orderProducts = (order: Order) => productsForOrder(order, productMap ?? new Map());
  useEffect(() => { setDisplayPage(0); setSelectedOrderIds(new Set()); },
    [search, statusFilter, stageFilter, advancePaymentFilter, sourceFilter, assigneeFilter, startDate, endDate, activeTab]);

  const [datePreset, setDatePreset] = useState<string>('all');
  const clearDateFilter = () => {
    setStartDate(undefined);
    setEndDate(undefined);
    setDatePreset('all');
  };
  /** Date presets (Dhaka days); "custom" shows the From / To pickers. */
  const applyDatePreset = (p: string) => {
    setDatePreset(p);
    const now = new Date();
    const ranges: Record<string, [Date | undefined, Date | undefined]> = {
      all: [undefined, undefined],
      today: [now, now],
      yesterday: [subDays(now, 1), subDays(now, 1)],
      '7d': [subDays(now, 6), now],
      '30d': [subDays(now, 29), now],
      month: [startOfMonth(now), now],
      year: [new Date(`${format(now, 'yyyy')}-01-01T00:00:00+06:00`), now],
    };
    if (p === 'custom') return;
    const [a, b] = ranges[p] ?? ranges.all;
    setStartDate(a);
    setEndDate(b);
  };

  const dateControl = (
    <>
          <Select value={datePreset} onValueChange={applyDatePreset}>
            <SelectTrigger className="h-9 w-[132px]" aria-label="Date">
              <CalendarIcon className="mr-1 h-4 w-4 shrink-0 text-muted-foreground" />
              <SelectValue />
            </SelectTrigger>
            <SelectContent>
              <SelectItem value="all">Any date</SelectItem>
              <SelectItem value="today">Today</SelectItem>
              <SelectItem value="yesterday">Yesterday</SelectItem>
              <SelectItem value="7d">Last 7 days</SelectItem>
              <SelectItem value="30d">Last 30 days</SelectItem>
              <SelectItem value="month">This month</SelectItem>
              <SelectItem value="year">This year</SelectItem>
              <SelectItem value="custom">Custom…</SelectItem>
            </SelectContent>
          </Select>
          {datePreset === 'custom' && (
            <div className="flex items-center gap-1.5">
              {([['From', startDate, setStartDate], ['To', endDate, setEndDate]] as const).map(([label, value, set]) => (
                <Popover key={label}>
                  <PopoverTrigger asChild>
                    <Button variant="outline" size="sm" className={cn('h-9 w-[118px] justify-start font-normal', !value && 'text-muted-foreground')}>
                      {value ? format(value, 'dd MMM yy') : label}
                    </Button>
                  </PopoverTrigger>
                  <PopoverContent className="w-auto p-0" align="start">
                    <Calendar mode="single" selected={value} onSelect={set} initialFocus className="p-3 pointer-events-auto" />
                  </PopoverContent>
                </Popover>
              ))}
            </div>
          )}
    </>
  );
  const hasDateFilter = startDate || endDate;

  const toggleOrderSelection = (orderId: string) => {
    const newSelected = new Set(selectedOrderIds);
    if (newSelected.has(orderId)) {
      newSelected.delete(orderId);
    } else {
      newSelected.add(orderId);
    }
    setSelectedOrderIds(newSelected);
  };

  const toggleSelectAll = () => {
    if (displayedOrders.length === 0) return;

    const pageIds = displayedOrders.map((o) => o.id);
    const allPageSelected = pageIds.every((id) => selectedOrderIds.has(id));
    if (allPageSelected) {
      setSelectedOrderIds(new Set());
    } else {
      setSelectedOrderIds(new Set(pageIds));
    }
  };

  const clearSelection = () => {
    setSelectedOrderIds(new Set());
  };

  const selectedOrders = orders?.filter((o) => selectedOrderIds.has(o.id)) || [];
  const isAllSelected = displayedOrders.length > 0 && displayedOrders.every((o) => selectedOrderIds.has(o.id));
  const isSomeSelected = selectedOrderIds.size > 0;
  const boss = useIsOrderBoss();
  const teamSettings = useOrderTeamSettings();
  const { data: teamMembers } = useTeamMembers(true);
  const assignBulk = useAssignOrders();
  const overdue = overdueCount((orders ?? []) as never, teamSettings).due;
  const assignSelected = (v: string) => {
    const ids = [...selectedOrderIds];
    const done = (r: { assigned: number }) => { toast({ title: `${r.assigned} order${r.assigned === 1 ? '' : 's'} updated` }); clearSelection(); };
    const fail = (e: Error) => toast({ title: 'Not assigned', description: e.message, variant: 'destructive' });
    if (v === '__share') assignBulk.mutate({ order_ids: ids, mode: 'round_robin', user_ids: (teamMembers ?? []).map((m) => m.user_id) }, { onSuccess: done, onError: fail });
    else assignBulk.mutate({ order_ids: ids, user_id: v === '__none' ? null : v }, { onSuccess: done, onError: fail });
  };

  const { allowed: canExportData, guard: guardExport } = useCustomerExport();
  /** Order lists hold names, phones and addresses: needs the download permission and is logged first. */
  const exportToCSV = (rows: Order[]) => (rows.length ? guardExport('orders', rows.length, () => doExportCSV(rows)) : doExportCSV(rows));
  const doExportCSV = (ordersToExport: Order[]) => {
    if (!ordersToExport.length) {
      toast({ title: 'No orders to export', variant: 'destructive' });
      return;
    }

    const headers = [
      'Order Number',
      'Date',
      'Customer Name',
      'Customer Phone',
      'Customer Address',
      'Shipping Zone',
      'Status',
      'Payment Status',
      'Subtotal',
      'Shipping Cost',
      'Total',
      'Consignment ID',
      'Tracking Code',
      'Notes',
      'Admin Notes',
      'Risk Score',
      'Flagged',
    ];

    const rows = ordersToExport.map((order) => [
      order.order_number,
      format(new Date(order.created_at), 'yyyy-MM-dd HH:mm:ss'),
      order.customer_name,
      order.customer_phone,
      `"${order.customer_address.replace(/"/g, '""')}"`,
      order.shipping_zone.replace('_', ' '),
      order.status,
      order.payment_status,
      order.subtotal,
      order.shipping_cost,
      order.total,
      order.consignment_id || '',
      order.tracking_code || '',
      customerNote(order.notes) ? `"${customerNote(order.notes)!.replace(/"/g, '""')}"` : '',
      order.admin_notes ? `"${order.admin_notes.replace(/"/g, '""')}"` : '',
      order.risk_score,
      order.is_flagged ? 'Yes' : 'No',
    ]);

    const csvContent = [
      headers.join(','),
      ...rows.map((row) => row.join(',')),
    ].join('\n');

    const blob = new Blob([csvContent], { type: 'text/csv;charset=utf-8;' });
    const link = document.createElement('a');
    const url = URL.createObjectURL(blob);
    link.setAttribute('href', url);
    link.setAttribute(
      'download',
      `orders_export_${format(new Date(), 'yyyy-MM-dd_HH-mm')}.csv`
    );
    link.style.visibility = 'hidden';
    document.body.appendChild(link);
    link.click();
    document.body.removeChild(link);

    toast({
      title: 'Export successful',
      description: `Exported ${ordersToExport.length} orders to CSV`,
    });
  };

  return (
    <AdminLayout containWideContent hideBreadcrumb>
      <div className="space-y-4 min-w-0 max-w-full">
        {/* One header: what this view is, and its actions (no repeated breadcrumb/title/tabs). */}
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div className="min-w-0">
            <h1 className="text-xl font-bold tracking-tight sm:text-2xl">
              {activeTab === 'abandoned' ? 'Incomplete Orders' : activeTab === 'trash' ? 'Trash' : 'Orders'}
            </h1>
            <p className="text-xs text-muted-foreground sm:text-sm">
              {activeTab === 'abandoned' ? `Checkouts the customer did not finish${orders ? ` · ${abandonedOrders.length}` : ''}`
                : activeTab === 'trash' ? `Deleted orders — restore, or delete for good if the courier never picked it up${trashFetched ? ` · ${deletedOrders.length}` : ''}`
                : `${showSkeleton || !orderCounts ? '…' : orderCounts.stages.all ?? orderCounts.active} active orders`}
            </p>
          </div>
          {activeTab === 'active' && (
            <div className="flex items-center gap-2">
              <Button variant="outline" size="sm" className="h-9 gap-1.5" onClick={() => syncDeliveryStatus.mutate()} disabled={syncDeliveryStatus.isPending} title="Check every open parcel with the courier">
                {syncDeliveryStatus.isPending ? <Loader2 className="h-4 w-4 animate-spin" /> : <RefreshCw className="h-4 w-4" />}
                <span className="hidden sm:inline">Sync Courier</span>
              </Button>
              <Button variant="outline" size="sm" className="h-9 gap-1.5" onClick={() => exportToCSV(filteredOrders || [])} disabled={!filteredOrders?.length || hasNextPage || !canExportData} title="Export the orders shown to CSV">
                <Download className="h-4 w-4" />
                <span className="hidden sm:inline">Export</span>
              </Button>
              <Button size="sm" className="h-9 gap-1.5" onClick={() => setCreateOrderOpen(true)}>
                <Plus className="h-4 w-4" />
                Create Order
              </Button>
            </div>
          )}
        </div>
        {syncProgress && (
          <div role="status" aria-live="polite" className="text-xs text-muted-foreground">
            {syncProgress.totalOrders === 0 ? 'No open parcels to check' : (
              <details>
                <summary className="cursor-pointer">
                  {syncProgress.running
                    ? `Courier sync: batch ${Math.min(syncProgress.batches.length + 1, syncProgress.totalBatches)} of ${syncProgress.totalBatches}…`
                    : syncProgress.stoppedReason ? 'Courier sync stopped' : 'Courier sync finished'}
                </summary>
                <ul className="mt-1 space-y-0.5">
                  {syncProgress.batches.map((b) => (
                    <li key={b.index} className={b.state === 'failed' ? 'text-destructive' : undefined}>
                      Batch {b.index}: {b.state === 'failed' ? b.message : `${b.checked} checked, ${b.updated} updated${b.errors ? `, ${b.errors} errors` : ''}`}
                    </li>
                  ))}
                  {syncProgress.stoppedReason && <li className="text-destructive">{syncProgress.stoppedReason}</li>}
                </ul>
              </details>
            )}
          </div>
        )}
        {(ordersError || isFetchNextPageError) && (
          <div role="alert" className="flex items-center justify-between gap-3 border border-destructive rounded-md p-3 text-destructive">
            <span>Orders could not be fully loaded. Check your connection and retry.</span>
            <Button variant="outline" onClick={() => isFetchNextPageError ? fetchNextPage() : refetchOrders()}>Retry</Button>
          </div>
        )}

        {/* Views are chosen from the sidebar (Orders › All / New / Incomplete / Trash). */}
        <Tabs value={activeTab} onValueChange={setActiveTab}>
          <TabsContent value="active" className="mt-0 space-y-3">

        <div className="-mx-3 overflow-x-auto px-3 sm:mx-0 sm:px-0" role="group" aria-label="Work queues">
          <div className="flex w-max gap-1.5 pb-1">
            {WORK_STAGES.map((s) => {
              const count = orderCounts?.stages[s.key] ?? 0;
              if (s.optional && count === 0 && stageFilter !== s.key) return null;
              const on = stageFilter === s.key;
              return (
                <button key={s.key} type="button" title={s.hint} aria-pressed={on} onClick={() => setStageFilter(s.key)}
                  className={cn('flex h-8 shrink-0 items-center gap-1 rounded-full border px-2.5 text-[13px] transition-colors',
                    on ? 'border-primary bg-primary text-primary-foreground' : 'bg-background hover:border-primary/50',
                    !on && s.optional && 'border-red-300 text-red-700 dark:text-red-300')}>
                  {s.label}
                  <span className={cn('rounded-full px-1.5 text-xs tabular-nums', on ? 'bg-primary-foreground/20' : 'bg-muted text-muted-foreground')}>
                    {showSkeleton || !orderCounts ? '—' : count}
                  </span>
                </button>
              );
            })}
          </div>
        </div>

        {courierEvidence.isError && <div className="flex items-center gap-2 text-sm text-destructive" role="alert">
          Saved courier updates could not be loaded.
          <Button variant="outline" size="sm" disabled={courierEvidence.isFetching} onClick={() => courierEvidence.refetch()}>Retry courier updates</Button>
        </div>}

        <div className="flex flex-wrap items-center gap-2">
          <div className="relative min-w-[180px] flex-1 sm:max-w-sm">
            <Search className="absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-muted-foreground" />
            <Input placeholder="Search number, name, phone, campaign or ad…" value={search} onChange={(e) => setSearch(e.target.value)} className="h-9 pl-9" aria-label="Search in orders" />
          </div>
          {dateControl}
          <Select value={advancePaymentFilter} onValueChange={setAdvancePaymentFilter}>
            <SelectTrigger className="h-9 w-[150px]" aria-label="Advance payment">
              <SelectValue placeholder="Advance Payment" />
            </SelectTrigger>
            <SelectContent>
              <SelectItem value="all">Any payment</SelectItem>
              {ADVANCE_PAYMENT_STATUSES.map((status) => (
                <SelectItem key={status} value={status}>
                  {advancePaymentStatusLabels[status]}
                </SelectItem>
              ))}
            </SelectContent>
          </Select>
          <Select value={sourceFilter} onValueChange={setSourceFilter}>
            <SelectTrigger className="h-9 w-[150px]" aria-label="Order source">
              <SelectValue placeholder="Source" />
            </SelectTrigger>
            <SelectContent>
              <SelectItem value="all">Any source</SelectItem>
              {SOURCE_FILTER_CHANNELS.map((ch) => <SelectItem key={ch} value={ch}>{CHANNEL_LABEL[ch]}</SelectItem>)}
            </SelectContent>
          </Select>
          <Select value={assigneeFilter} onValueChange={setAssigneeFilter}>
            <SelectTrigger className="h-9 w-[150px]" aria-label="Assigned to">
              <SelectValue placeholder="Assigned to" />
            </SelectTrigger>
            <SelectContent>
              <SelectItem value="all">Anyone</SelectItem>
              <SelectItem value="me">My orders</SelectItem>
              <SelectItem value="none">Unassigned</SelectItem>
              {(teamMembers ?? []).filter((m) => m.user_id !== user?.id).map((m) => <SelectItem key={m.user_id} value={m.user_id}>{m.name}</SelectItem>)}
            </SelectContent>
          </Select>
          {overdue > 0 && (
            <Badge variant="destructive" className="h-9 rounded-md px-2.5 text-sm font-medium" data-testid="overdue-count" title="New orders nobody has called or noted yet">
              {overdue} not called yet
            </Badge>
          )}
          {statusFilter !== 'all' && (
            <Badge variant="secondary" className="h-9 gap-1 rounded-md px-2.5 text-sm font-normal">
              Status: {STATUS_LABELS[statusFilter as OrderStatus] ?? statusFilter}
              <button type="button" onClick={() => setStatusFilter('all')} aria-label="Clear status filter" className="ml-1 rounded hover:bg-muted"><X className="h-3.5 w-3.5" /></button>
            </Badge>
          )}
          {hasDateFilter && (stageFilter === 'delivered' || stageFilter === 'partial' || statusFilter === 'delivered' || statusFilter === 'partial_delivered') && (
            <span className="text-xs text-muted-foreground">Date = delivery date</span>
          )}
          {(hasDateFilter || statusFilter !== 'all' || advancePaymentFilter !== 'all' || sourceFilter !== 'all' || assigneeFilter !== 'all' || search) && (
            <Button variant="ghost" size="sm" className="h-9" onClick={() => { clearDateFilter(); setStatusFilter('all'); setAdvancePaymentFilter('all'); setSourceFilter('all'); setAssigneeFilter('all'); setSearch(''); }}>
              Clear filters
            </Button>
          )}
        </div>

        {isSomeSelected && (
          <div className="flex flex-col sm:flex-row items-start sm:items-center justify-between gap-3 bg-primary/5 border border-primary/20 rounded-lg px-4 py-3 animate-fade-in">
            <div className="flex items-center gap-3">
              <Badge variant="secondary" className="text-sm">
                {selectedOrderIds.size} selected
              </Badge>
              <Button variant="ghost" size="sm" onClick={clearSelection}>
                <X className="h-4 w-4 mr-1" />
                Clear
              </Button>
            </div>
            <div className="flex items-center gap-2 flex-wrap">
              <Select value="" onValueChange={(v) => assignSelected(v)} disabled={assignBulk.isPending}>
                <SelectTrigger className="h-9 w-[150px]" aria-label="Assign selected orders"><SelectValue placeholder="Assign to…" /></SelectTrigger>
                <SelectContent>
                  {boss && <SelectItem value="__share">Share equally</SelectItem>}
                  {boss && <SelectItem value="__none">Nobody</SelectItem>}
                  {boss ? (teamMembers ?? []).map((m) => <SelectItem key={m.user_id} value={m.user_id}>{m.name}</SelectItem>)
                    : <SelectItem value={user?.id ?? '__me'}>Me</SelectItem>}
                </SelectContent>
              </Select>
              <Button
                size="sm"
                variant="outline"
                onClick={() => setBulkStatusOpen(true)}
              >
                <RefreshCw className="h-4 w-4 sm:mr-2" />
                <span className="hidden sm:inline">Change Status</span>
              </Button>
              <Button
                size="sm"
                variant="outline"
                onClick={() => setLabelOrders((orders ?? []).filter((o) => selectedOrderIds.has(o.id)))}
                title="Print parcel labels for the selected booked orders"
              >
                <Printer className="h-4 w-4 sm:mr-2" />
                <span className="hidden sm:inline">Print Labels</span>
              </Button>
              <Button
                size="sm"
                onClick={() => setBulkShippingOpen(true)}
              >
                <Truck className="h-4 w-4 sm:mr-2" />
                <span className="hidden sm:inline">Bulk Ship</span>
              </Button>
              <Button
                size="sm"
                variant="destructive"
                onClick={() => setBulkDeleteOpen(true)}
              >
                <Trash2 className="h-4 w-4 sm:mr-2" />
                <span className="hidden sm:inline">Delete</span>
              </Button>
            </div>
          </div>
        )}

        {/* Mobile Card View */}
        {isMobile ? (
          showSkeleton ? (
            <div aria-label="Loading orders" className="space-y-3">{Array.from({ length: 5 }, (_, i) => <Skeleton key={i} className="h-24 w-full" />)}</div>
          ) : filteredOrders?.length === 0 ? (
            <p className="text-center py-8 text-muted-foreground">No orders found</p>
          ) : (
            <OrderCardView
              orders={displayedOrders}
              selectedOrderIds={selectedOrderIds}
              onToggleSelection={toggleOrderSelection}
              onViewOrder={openOrder}
              onWhatsAppShare={setWhatsappOrder}
              onQuickEdit={setQuickEditOrder}
              onPrintLabel={(o) => setLabelOrders([o])}
              onPrintInvoice={printInvoiceFor}
              onDeleteOrder={setDeleteOrderId}
              onStatusChange={(id, status) => requestStatusChange({ id, status })}
              statusCtx={statusCtx}
              courierDisplayMap={courierEvidence.data}
              riskMap={riskMap}
              courierLoading={courierEvidence.isLoading}
              courierError={courierEvidence.isError}
              busyOrderIds={busyOrderIds}
              onStatusAction={handleStatusAction}
              onConfirmPayment={setConfirmPaymentOrder}
              onResendRetryLink={(order) => {
                setResendingRetryLink(order.id);
                resendRetryLinkMutation.mutate(order);
              }}
              onShippingConfirm={setShippingConfirmOrder}
              resendingRetryLink={resendingRetryLink}
              ratingMap={ratingMap}
              historyOf={historyOf}
              ratingsLoading={ratingsLoading}
              ratingLoadingFor={ratingLoadingFor}
              ratingsError={!!ratingsError}
              onRatingDetails={setRatingDetailPhone}
              productMap={new Map(displayedOrders.map(order => [order.id, orderProducts(order)]))}
              productsLoading={productsLoading}
              productsError={!!productsError}
              financeMap={showProfit ? orderFinance : undefined}
            />
          )
        ) : (
        <div className="rounded-md border">
          <Table className="[&_td]:px-2 [&_th]:px-2">
            <TableHeader>
              <TableRow>
                <TableHead className="w-8">
                  <Checkbox
                    checked={isAllSelected}
                    onCheckedChange={toggleSelectAll}
                    aria-label="Select all orders"
                  />
                </TableHead>
                <TableHead>Order</TableHead>
                <TableHead>Product</TableHead>
                <TableHead>Customer</TableHead>
                <TableHead>{showProfit ? 'Money & profit' : 'Money'}</TableHead>
                <TableHead>Status &amp; next step</TableHead>
                <TableHead className="text-right">Actions</TableHead>
              </TableRow>
            </TableHeader>
            <TableBody>
              {showSkeleton ? (
                Array.from({ length: 5 }, (_, i) => <TableRow key={i}>
                  {Array.from({ length: 7 }, (_, j) => <TableCell key={j}><Skeleton className="h-5 w-full" /></TableCell>)}
                </TableRow>)
              ) : filteredOrders?.length === 0 ? (
                <TableRow>
                  <TableCell colSpan={7} className="text-center py-8 text-muted-foreground">
                    No orders found
                  </TableCell>
                </TableRow>
              ) : (
                displayedOrders.map((order) => {
                  const isPendingAdvancePayment = order.advance_payment_status === 'pending';
                  const isFailedAdvancePayment = order.advance_payment_status === 'failed';
                  const needsPaymentAction = isPendingAdvancePayment || isFailedAdvancePayment;
                  return (
                  <TableRow 
                    key={order.id}
                    className={cn(
                      selectedOrderIds.has(order.id) && 'bg-primary/5',
                      isPendingAdvancePayment && 'bg-orange-50 dark:bg-orange-950/20 border-l-4 border-l-orange-500',
                      isFailedAdvancePayment && 'bg-red-50 dark:bg-red-950/20 border-l-4 border-l-red-500'
                    )}
                  >
                    <TableCell className="align-top pt-5">
                      <Checkbox
                        checked={selectedOrderIds.has(order.id)}
                        onCheckedChange={() => toggleOrderSelection(order.id)}
                        aria-label={`Select order ${order.order_number}`}
                      />
                    </TableCell>
                    <TableCell className="align-top">
                      <div className="flex flex-wrap items-center gap-1.5">
                        <span className="font-medium">#{order.order_number}</span>
                        <LandingBadge slug={(order as any).landing_slug} /><SourceBadge order={order as any} />
                        <OrderLockBadge orderId={order.id} /><OrderRowTeam order={order as never} /><RiskBadge risk={riskMap?.[order.id]} />
                        {isPendingAdvancePayment && (
                          <Badge variant="destructive" className="text-xs animate-pulse flex items-center gap-1">
                            <CreditCard className="h-3 w-3" />
                            Payment Due
                          </Badge>
                        )}
                        {order.is_flagged && (
                          <AlertTriangle className="h-4 w-4 text-yellow-500" />
                        )}
                        {order.consignment_id && (
                          <Truck className="h-4 w-4 text-purple-500" />
                        )}
                      </div>
                      <div className="mt-1 whitespace-nowrap text-xs text-muted-foreground">{format(new Date(order.created_at), 'dd MMM yy')}</div>
                      <div className="whitespace-nowrap text-xs text-muted-foreground">{format(new Date(order.created_at), 'hh:mm a')}</div>
                    </TableCell>
                    <TableCell className="align-top"><OrderProductSummary items={orderProducts(order)} loading={productsLoading} error={!!productsError} /></TableCell>
                    <TableCell className="align-top">
                      <div className="min-w-[150px] max-w-[210px]">
                        <button type="button" onClick={() => setQuickEditOrder(order)} title="Quick edit — customer, items, price"
                          className="text-left font-medium break-words hover:text-primary hover:underline">{order.customer_name}</button>
                        <div className="flex flex-wrap items-center gap-1.5 text-sm text-muted-foreground">
                          <PhoneLink phone={order.customer_phone} className="text-foreground" />
                          <Badge variant="outline" className="px-1.5 py-0 text-[10px] font-normal capitalize">{order.shipping_zone.replace('_', ' ')}</Badge>
                        </div>
                        <CourierRatingSummary row={ratingMap.get(courierPhone(order.customer_phone))} loading={ratingLoadingFor(order.customer_phone)} error={!!ratingsError} onDetails={() => setRatingDetailPhone(order.customer_phone)} /><ReturningCustomerBadge counts={historyOf(order.customer_phone)} status={order.status} />
                        {order.customer_address && (
                          <div className="text-xs text-muted-foreground truncate max-w-[200px]" title={order.customer_address}>
                            {order.customer_address}
                          </div>
                        )}
                      </div>
                    </TableCell>
                    <TableCell className="align-top">
                      <OrderMoneyCell order={order} fin={orderFinance?.get(order.id)} finLoading={orderFinanceLoading} showProfit={showProfit} />
                    </TableCell>
                    <TableCell className="align-top">
                      <div className="max-w-[220px] break-words [&_*]:whitespace-normal">
                        <OrderStatusCell order={order as unknown as TransitionOrder} ctx={statusCtx} busy={busyOrderIds.has(order.id)} onAction={handleStatusAction}
                          courierDisplay={courierEvidence.data?.get(order.id)} courierLoading={courierEvidence.isLoading} courierError={courierEvidence.isError} />
                        {order.consignment_id && <ConsignmentLine id={order.consignment_id} tracking={order.tracking_code} />}
                      </div>
                    </TableCell>
                    <TableCell className="align-top text-right">
                      <div className="ml-auto flex w-max items-start justify-end gap-0.5">
                        {isFailedAdvancePayment && (
                          <Button
                            variant="ghost"
                            size="icon"
                            className="text-orange-600 hover:text-orange-700 hover:bg-orange-50"
                            onClick={() => {
                              setResendingRetryLink(order.id);
                              resendRetryLinkMutation.mutate(order);
                            }}
                            disabled={resendingRetryLink === order.id}
                            title="Resend Payment Retry Link"
                          >
                            {resendingRetryLink === order.id ? (
                              <Loader2 className="h-4 w-4 animate-spin" />
                            ) : (
                              <Send className="h-4 w-4" />
                            )}
                          </Button>
                        )}
                        {needsPaymentAction && (
                          <Button
                            variant="ghost"
                            size="icon"
                            className="text-green-600 hover:text-green-700 hover:bg-green-50"
                            onClick={() => setConfirmPaymentOrder(order)}
                            disabled={confirmAdvancePaymentMutation.isPending}
                            title="Confirm Advance Payment"
                          >
                            <Check className="h-4 w-4" />
                          </Button>
                        )}
                        <OrderActionsMenu orderNumber={order.order_number} canLabel={!!order.consignment_id}
                          onView={() => openOrder(order)} onQuickEdit={() => setQuickEditOrder(order)}
                          onWhatsApp={() => setWhatsappOrder(order)} onLabel={() => setLabelOrders([order])}
                          onInvoice={() => printInvoiceFor(order)} onDelete={() => setDeleteOrderId(order.id)} />
                      </div>
                    </TableCell>
                  </TableRow>
                  );
                })
              )}
            </TableBody>
          </Table>
        </div>
        )}
        <OrdersMoneySummary orders={displayedOrders} finance={orderFinance} showProfit={showProfit} />
        <div className="flex flex-wrap items-center justify-between gap-3">
          <span className="text-sm text-muted-foreground">
            {hasNextPage ? 'Loading older orders…' : `${filteredOrders?.length ?? 0} orders`} · Page {currentPage + 1} of {pageCount}
          </span>
          <div className="flex items-center gap-2">
            <Button variant="outline" size="sm" disabled={currentPage === 0} onClick={() => setDisplayPage(currentPage - 1)}>Previous</Button>
            <Button variant="outline" size="sm" disabled={currentPage >= pageCount - 1} onClick={() => setDisplayPage(currentPage + 1)}>Next</Button>
          </div>
        </div>
          </TabsContent>

          <TabsContent value="abandoned" className="mt-4 space-y-4">
            <div className="flex flex-wrap items-center gap-2">
              <Input aria-label="Search incomplete orders" placeholder="Search incomplete orders…" value={search} onChange={e => setSearch(e.target.value)} className="h-9 max-w-sm" />
              {dateControl}
              {hasDateFilter && <Button variant="ghost" size="sm" className="h-9" onClick={clearDateFilter}>Clear dates</Button>}
              <Select value={incompleteSort} onValueChange={(v) => { setIncompleteSort(v as 'newest' | 'priority'); setDisplayPage(0); }}>
                <SelectTrigger className="h-9 w-[170px]" aria-label="Sort incomplete orders"><SelectValue /></SelectTrigger>
                <SelectContent><SelectItem value="priority">Call first: best</SelectItem><SelectItem value="newest">Newest first</SelectItem></SelectContent>
              </Select>
            </div>
            {showSkeleton ? <Skeleton className="h-48 w-full" /> : abandonedOrders.length === 0 ? (
              <div className="text-center py-12 text-muted-foreground">
                <PhoneCall className="h-12 w-12 mx-auto mb-4 opacity-30" />
                <p className="text-lg font-medium">No incomplete checkouts</p>
                <p className="text-sm">All incomplete orders from customers will appear here for recovery</p>
              </div>
            ) : (
              isMobile ? <div className="space-y-3">
                {displayedAbandonedOrders.map(order => <div key={order.id} className="rounded-lg border bg-card p-4 space-y-3">
                  <div className="flex justify-between gap-2"><span className="inline-flex flex-wrap items-center gap-1.5 font-semibold">#{order.order_number}<LandingBadge slug={(order as any).landing_slug} /><SourceBadge order={order as any} /><OrderRowTeam order={order as never} /><PriorityBadge p={priorityOf(order as never)} /><CallBackBadge at={(order as { follow_up_at?: string | null }).follow_up_at} /></span><span className="font-semibold text-primary">৳{order.total}</span></div>
                  <Badge variant="outline">Incomplete</Badge>
                  <div><p className="font-medium break-words">{order.customer_name}</p><p className="text-sm"><PhoneLink phone={order.customer_phone} /></p>
                    <CourierRatingSummary row={ratingMap.get(courierPhone(order.customer_phone))} loading={ratingLoadingFor(order.customer_phone)} error={!!ratingsError} onDetails={() => setRatingDetailPhone(order.customer_phone)} /><ReturningCustomerBadge counts={historyOf(order.customer_phone)} status={order.status} /></div>
                  <OrderProductSummary items={orderProducts(order)} loading={productsLoading} error={!!productsError} />
                  <div className="flex flex-wrap items-center gap-2 border-t pt-3">
                    <Button size="sm" onClick={() => confirmAbandonedOrder(order)} disabled={confirmingAbandonedId === order.id}><Check className="h-4 w-4 mr-1" />Confirm</Button>
                    <Button size="sm" variant="outline" onClick={() => requestStatusChange({ id: order.id, status: 'cancelled' })} disabled={updateStatusMutation.isPending}><X className="h-4 w-4 mr-1" />Cancel</Button>
                    <Button size="sm" variant="outline" onClick={() => setFollowUpOrder(order)}><PhoneCall className="h-4 w-4 mr-1" />Call later</Button>
                    <Button size="sm" variant="outline" onClick={() => resetOrderLimit(order.customer_phone)} disabled={resettingLimitPhone === order.customer_phone}><Unlock className="h-4 w-4 mr-1" />Reset limit</Button>
                    <Button size="icon" variant="ghost" aria-label="View incomplete order" onClick={() => openOrder(order)}><Eye className="h-4 w-4" /></Button>
                    <Button size="icon" variant="ghost" className="text-destructive" aria-label="Move incomplete order to Trash" onClick={() => setPermanentDeleteOrderId(order.id)}><Trash2 className="h-4 w-4" /></Button>
                  </div>
                </div>)}
              </div> :
              <div className="rounded-md border overflow-x-auto">
                <Table>
                  <TableHeader>
                    <TableRow>
                      <TableHead>Order #</TableHead>
                      <TableHead>Customer</TableHead>
                      <TableHead>Courier rating</TableHead>
                      <TableHead>Product</TableHead>
                      <TableHead>Total</TableHead>
                      <TableHead className="hidden sm:table-cell">Time</TableHead>
                      <TableHead className="text-right">Actions</TableHead>
                    </TableRow>
                  </TableHeader>
                  <TableBody>
                    {displayedAbandonedOrders.map((order) => {
                      const timeAgo = (() => {
                        const diff = Date.now() - new Date(order.created_at).getTime();
                        const hours = Math.floor(diff / (1000 * 60 * 60));
                        if (hours < 1) return `${Math.floor(diff / (1000 * 60))} min ago`;
                        if (hours < 24) return `${hours}h ago`;
                        return `${Math.floor(hours / 24)}d ago`;
                      })();

                      return (
                        <TableRow key={order.id} className="bg-cyan-50/30 dark:bg-cyan-950/10">
                          <TableCell>
                            <span className="inline-flex flex-wrap items-center gap-1.5"><span className="font-medium">#{order.order_number}</span><LandingBadge slug={(order as any).landing_slug} /><SourceBadge order={order as any} /><OrderLockBadge orderId={order.id} /><OrderRowTeam order={order as never} /><PriorityBadge p={priorityOf(order as never)} /><CallBackBadge at={(order as { follow_up_at?: string | null }).follow_up_at} /></span>
                          </TableCell>
                          <TableCell>
                            <div>
                              <div className="font-medium">{order.customer_name}</div>
                              <div className="text-sm"><PhoneLink phone={order.customer_phone} /></div>
                              <div className="text-xs text-muted-foreground truncate max-w-[200px]">{order.customer_address}</div>
                            </div>
                          </TableCell>
                          <TableCell><CourierRatingSummary row={ratingMap.get(courierPhone(order.customer_phone))} loading={ratingLoadingFor(order.customer_phone)} error={!!ratingsError} onDetails={() => setRatingDetailPhone(order.customer_phone)} /><ReturningCustomerBadge counts={historyOf(order.customer_phone)} status={order.status} /></TableCell>
                          <TableCell><OrderProductSummary items={orderProducts(order)} loading={productsLoading} error={!!productsError} /></TableCell>
                          <TableCell>৳{order.total}</TableCell>
                          <TableCell className="hidden sm:table-cell">
                            <div className="flex items-center gap-1 text-sm text-muted-foreground">
                              <Clock className="h-3 w-3" />
                              {timeAgo}
                            </div>
                          </TableCell>
                          <TableCell className="text-right">
                            <div className="flex items-center justify-end gap-1 sm:gap-2 flex-wrap">
                              <Button
                                size="sm"
                                variant="default"
                                className="gap-1"
                                onClick={() => confirmAbandonedOrder(order)}
                                disabled={confirmingAbandonedId === order.id}
                              >
                                {confirmingAbandonedId === order.id ? <Loader2 className="h-3 w-3 animate-spin" /> : <Check className="h-3 w-3" />}
                                Confirm
                              </Button>
                              <Button
                                size="sm"
                                variant="outline"
                                className="gap-1 text-destructive hover:text-destructive"
                                onClick={() => requestStatusChange({ id: order.id, status: 'cancelled' as OrderStatus })}
                                disabled={updateStatusMutation.isPending}
                              >
                                <X className="h-3 w-3" />
                                Cancel
                              </Button>
                              <Button size="sm" variant="outline" className="gap-1" onClick={() => setFollowUpOrder(order)} title="Schedule the next call">
                                <PhoneCall className="h-3 w-3" />
                                Call later
                              </Button>
                              <Button
                                size="sm"
                                variant="outline"
                                className="gap-1"
                                onClick={() => resetOrderLimit(order.customer_phone)}
                                disabled={resettingLimitPhone === order.customer_phone}
                                title="Reset this customer's 24-hour order limit"
                              >
                                {resettingLimitPhone === order.customer_phone ? <Loader2 className="h-3 w-3 animate-spin" /> : <Unlock className="h-3 w-3" />}
                                Reset Limit
                              </Button>
                              <Button
                                variant="ghost"
                                size="icon"
                                onClick={() => openOrder(order)}
                              >
                                <Eye className="h-4 w-4" />
                              </Button>
                              <Button
                                variant="ghost"
                                size="icon"
                                className="text-red-600 hover:text-red-700 hover:bg-red-50"
                                onClick={() => setPermanentDeleteOrderId(order.id)}
                                title="Move to Trash"
                              >
                                <Trash2 className="h-4 w-4" />
                              </Button>
                            </div>
                          </TableCell>
                        </TableRow>
                      );
                    })}
                  </TableBody>
                </Table>
              </div>
            )}
            <div className="flex flex-wrap items-center justify-between gap-2 text-sm">
              <span className="text-muted-foreground">{abandonedOrders.length} incomplete orders · Page {currentPage + 1} of {pageCount}</span>
              <div className="flex gap-2"><Button variant="outline" size="sm" disabled={currentPage === 0} onClick={() => setDisplayPage(currentPage - 1)}>Previous</Button><Button variant="outline" size="sm" disabled={currentPage + 1 >= pageCount} onClick={() => setDisplayPage(currentPage + 1)}>Next</Button></div>
            </div>
          </TabsContent>

          <TabsContent value="trash" className="mt-4 space-y-4">
            {selectedDeletedOrderIds.size > 0 && (
              <div className="flex flex-col sm:flex-row items-start sm:items-center gap-3 p-4 bg-muted rounded-lg">
                <span className="text-sm font-medium">{selectedDeletedOrderIds.size} selected</span>
                <div className="flex items-center gap-2">
                  {canPurge && (
                    <Button variant="destructive" size="sm" className="gap-1" onClick={() => setBulkPermanentDeleteOpen(true)}>
                      <Trash2 className="h-4 w-4" />
                      Delete for good
                    </Button>
                  )}
                  <Button
                    variant="outline"
                    size="sm"
                    onClick={() => setSelectedDeletedOrderIds(new Set())}
                  >
                    Cancel
                  </Button>
                </div>
              </div>
            )}
            <div className="rounded-md border overflow-x-auto">
              <Table>
                <TableHeader>
                  <TableRow>
                    <TableHead className="w-12">
                      <Checkbox
                        checked={deletedOrders.length > 0 && selectedDeletedOrderIds.size === deletedOrders.length}
                        onCheckedChange={toggleSelectAllDeletedOrders}
                        aria-label="Select all"
                      />
                    </TableHead>
                    <TableHead>Order #</TableHead>
                    <TableHead>Customer</TableHead>
                    <TableHead>Total</TableHead>
                    <TableHead className="hidden sm:table-cell">Status</TableHead>
                    <TableHead className="hidden md:table-cell">Deleted At</TableHead>
                    <TableHead className="text-right">Actions</TableHead>
                  </TableRow>
                </TableHeader>
                <TableBody>
                  {isLoadingDeleted ? (
                    <TableRow>
                      <TableCell colSpan={7} className="text-center py-8">
                        <Loader2 className="h-6 w-6 animate-spin mx-auto" />
                      </TableCell>
                    </TableRow>
                  ) : deletedOrders.length === 0 ? (
                    <TableRow>
                      <TableCell colSpan={7} className="text-center py-8 text-muted-foreground">
                        Trash is empty
                      </TableCell>
                    </TableRow>
                  ) : (
                    deletedOrders.map((order) => (
                      <TableRow key={order.id} className="opacity-70">
                        <TableCell>
                          <Checkbox
                            checked={selectedDeletedOrderIds.has(order.id)}
                            onCheckedChange={() => toggleDeletedOrderSelection(order.id)}
                            aria-label="Select order"
                          />
                        </TableCell>
                        <TableCell>
                          <span className="font-medium">#{order.order_number}</span>
                        </TableCell>
                        <TableCell>
                          <div>
                            <div className="font-medium">{order.customer_name}</div>
                            <div className="text-sm"><PhoneLink phone={order.customer_phone} /></div>
                          </div>
                        </TableCell>
                        <TableCell>৳{order.total}</TableCell>
                        <TableCell className="hidden sm:table-cell">
                          <Badge className={cn("text-xs", statusColors[order.status])}>
                            {STATUS_LABELS[order.status as OrderStatus] || order.status}
                          </Badge>
                        </TableCell>
                        <TableCell className="hidden md:table-cell">
                          {order.deleted_at ? format(new Date(order.deleted_at), 'MMM dd, yyyy') : '-'}
                        </TableCell>
                        <TableCell className="text-right">
                          <div className="flex justify-end gap-1 sm:gap-2">
                            <Button
                              variant="outline"
                              size="sm"
                              className="gap-1 sm:gap-2"
                              onClick={() => restoreOrderMutation.mutate(order.id)}
                              disabled={restoreOrderMutation.isPending}
                            >
                              <RotateCcw className="h-4 w-4" />
                              <span className="hidden sm:inline">Restore</span>
                            </Button>
                            {canPurge && (() => {
                              const block = purgeBlock(order);
                              return block ? (
                                <span className="hidden lg:inline self-center max-w-[180px] text-left text-[11px] leading-tight text-muted-foreground">{PURGE_BLOCK_TEXT[block]}</span>
                              ) : (
                                <Button
                                  variant="outline"
                                  size="sm"
                                  className="gap-1 text-destructive"
                                  aria-label="Delete for good"
                                  onClick={() => { setSelectedDeletedOrderIds(new Set([order.id])); setBulkPermanentDeleteOpen(true); }}
                                >
                                  <Trash2 className="h-4 w-4" />
                                  <span className="hidden sm:inline">Delete</span>
                                </Button>
                              );
                            })()}
                          </div>
                        </TableCell>
                      </TableRow>
                    ))
                  )}
                </TableBody>
              </Table>
            </div>
          </TabsContent>
        </Tabs>
      </div>


      <BulkShippingModal
        open={bulkShippingOpen}
        onOpenChange={setBulkShippingOpen}
        selectedOrders={selectedOrders}
        onComplete={clearSelection}
      />

      <BulkStatusModal
        open={bulkStatusOpen}
        onOpenChange={setBulkStatusOpen}
        selectedOrders={selectedOrders}
        onComplete={clearSelection}
      />

      <CreateOrderModal
        open={createOrderOpen}
        onOpenChange={setCreateOrderOpen}
      />

      <FollowUpDialog
        order={followUpOrder}
        onOpenChange={(o) => { if (!o) setFollowUpOrder(null); }}
        onSaved={() => {
          toast({ title: followUpOrder?.status === 'abandoned' ? 'Call-back scheduled' : 'Moved to Follow-up calls' });
          queryClient.invalidateQueries({ queryKey: ['admin-orders'] });
          queryClient.invalidateQueries({ queryKey: ['pending-orders-count'] });
        }}
      />

      <AlertDialog open={!!confirmPaymentOrder} onOpenChange={() => setConfirmPaymentOrder(null)}>
        <AlertDialogContent>
          <AlertDialogHeader>
            <AlertDialogTitle>Confirm Advance Payment</AlertDialogTitle>
            <AlertDialogDescription>
              Are you sure you want to confirm the advance payment for order{' '}
              <span className="font-semibold">{confirmPaymentOrder?.order_number}</span>?
              {confirmPaymentOrder?.advance_payment_amount && (
                <span className="block mt-2">
                  Amount: <span className="font-semibold">৳{confirmPaymentOrder.advance_payment_amount}</span>
                </span>
              )}
              {confirmPaymentOrder?.status === 'pending' && (
                <span className="block mt-2 text-primary">
                  This will also confirm the order and send SMS notification to the customer.
                </span>
              )}
            </AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter>
            <AlertDialogCancel>Cancel</AlertDialogCancel>
            <AlertDialogAction
              onClick={() => {
                if (confirmPaymentOrder) {
                  confirmAdvancePaymentMutation.mutate(confirmPaymentOrder);
                  setConfirmPaymentOrder(null);
                }
              }}
              disabled={confirmAdvancePaymentMutation.isPending}
            >
              {confirmAdvancePaymentMutation.isPending ? (
                <Loader2 className="h-4 w-4 animate-spin mr-2" />
              ) : null}
              Confirm Payment
            </AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>

      {/* Single Order Delete Dialog */}
      <OrderQuickEdit order={quickEditOrder} open={!!quickEditOrder} onOpenChange={(v) => { if (!v) setQuickEditOrder(null); }} onOpenDetails={openOrder} />
      <LabelPrintDialog orders={labelOrders ?? []} open={!!labelOrders} onOpenChange={(v) => { if (!v) setLabelOrders(null); }} />

      <AlertDialog open={!!deleteOrderId} onOpenChange={() => setDeleteOrderId(null)}>
        <AlertDialogContent>
          <AlertDialogHeader>
            <AlertDialogTitle>Delete order</AlertDialogTitle>
            <AlertDialogDescription>
              Delete this order? It goes to Trash and can be restored later.
            </AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter>
            <AlertDialogCancel>Cancel</AlertDialogCancel>
            <AlertDialogAction
              className="bg-destructive text-destructive-foreground hover:bg-destructive/90"
              onClick={() => {
                if (deleteOrderId) {
                  deleteOrderMutation.mutate(deleteOrderId);
                }
              }}
              disabled={deleteOrderMutation.isPending}
            >
              {deleteOrderMutation.isPending && <Loader2 className="h-4 w-4 animate-spin mr-2" />}
              Delete
            </AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>

      {/* Bulk Delete Dialog */}
      <AlertDialog open={bulkDeleteOpen} onOpenChange={setBulkDeleteOpen}>
        <AlertDialogContent>
          <AlertDialogHeader>
            <AlertDialogTitle>Delete several orders</AlertDialogTitle>
            <AlertDialogDescription>
              Delete {selectedOrderIds.size} orders? They go to Trash and can be restored.
            </AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter>
            <AlertDialogCancel>Cancel</AlertDialogCancel>
            <AlertDialogAction
              className="bg-destructive text-destructive-foreground hover:bg-destructive/90"
              onClick={() => bulkDeleteMutation.mutate(Array.from(selectedOrderIds))}
              disabled={bulkDeleteMutation.isPending}
            >
              {bulkDeleteMutation.isPending && <Loader2 className="h-4 w-4 animate-spin mr-2" />}
              Delete {selectedOrderIds.size}
            </AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>

      {/* Permanent Delete Dialog */}
      <AlertDialog open={!!permanentDeleteOrderId} onOpenChange={() => setPermanentDeleteOrderId(null)}>
        <AlertDialogContent>
          <AlertDialogHeader>
            <AlertDialogTitle>Move to Trash</AlertDialogTitle>
            <AlertDialogDescription>
              The order goes to Trash and can be restored later. Nothing is deleted for good here.
            </AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter>
            <AlertDialogCancel>Cancel</AlertDialogCancel>
            <AlertDialogAction
              className="bg-destructive text-destructive-foreground hover:bg-destructive/90"
              onClick={() => {
                if (permanentDeleteOrderId) {
                  permanentDeleteOrderMutation.mutate(permanentDeleteOrderId);
                }
              }}
              disabled={permanentDeleteOrderMutation.isPending}
            >
              {permanentDeleteOrderMutation.isPending && <Loader2 className="h-4 w-4 animate-spin mr-2" />}
              Move to Trash
            </AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>

      {/* Bulk Permanent Delete Dialog */}
      <AlertDialog open={bulkPermanentDeleteOpen} onOpenChange={setBulkPermanentDeleteOpen}>
        <AlertDialogContent>
          <AlertDialogHeader>
            <AlertDialogTitle className="text-destructive">Delete for good</AlertDialogTitle>
            <AlertDialogDescription asChild>
              <div className="space-y-2">
                <p>
                  <strong>Warning:</strong> {purgeSummary.ok} orders and their items will be deleted for good and cannot be brought back.
                  Stock held for orders the courier did not pick up goes back to the shelf.
                </p>
                {purgeSummary.blocked.length > 0 && (
                  <div className="rounded-md bg-muted p-2 text-xs">
                    <p className="font-medium mb-1">{purgeSummary.blocked.length} will not be deleted:</p>
                    <ul className="space-y-0.5">
                      {purgeSummary.blocked.slice(0, 8).map((b) => <li key={b.id}>#{b.number} — {PURGE_BLOCK_TEXT[b.block]}</li>)}
                      {purgeSummary.blocked.length > 8 && <li>…and {purgeSummary.blocked.length - 8} more</li>}
                    </ul>
                  </div>
                )}
              </div>
            </AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter>
            <AlertDialogCancel>Cancel</AlertDialogCancel>
            <AlertDialogAction
              className="bg-destructive text-destructive-foreground hover:bg-destructive/90"
              onClick={(e) => { e.preventDefault(); bulkPermanentDeleteOrderMutation.mutate(purgeSummary.ids); }}
              disabled={bulkPermanentDeleteOrderMutation.isPending || purgeSummary.ok === 0}
            >
              {bulkPermanentDeleteOrderMutation.isPending && <Loader2 className="h-4 w-4 animate-spin mr-2" />}
              Delete {purgeSummary.ok} for good
            </AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>

      {/* Rating Detail Dialog */}
      <Dialog open={!!ratingDetailPhone} onOpenChange={(open) => !open && setRatingDetailPhone(null)}>
        <DialogContent className="max-w-md">
          <DialogHeader>
            <DialogTitle className="flex items-center gap-2">
              <TrendingUp className="h-5 w-5" />
              Courier rating details
            </DialogTitle>
          </DialogHeader>
          {ratingDetailPhone && (
            <div className="space-y-2">
              <p className="text-sm text-muted-foreground">Phone: {ratingDetailPhone}</p>
              <CustomerCourierRating phone={ratingDetailPhone} />
            </div>
          )}
        </DialogContent>
      </Dialog>

      <CancelOrderDialog
        open={!!cancelTarget}
        booked={!!cancelTarget?.booked}
        pending={cancelWithReason.isPending}
        onOpenChange={(o) => !o && setCancelTarget(null)}
        onConfirm={(reason, courierCancelled) => cancelTarget && cancelWithReason.mutate({ id: cancelTarget.id, reason, courierCancelled })}
      />

      {/* Shipping Confirm Modal */}
      <ShippingConfirmModal
        open={!!shippingConfirmOrder}
        onOpenChange={(open) => !open && setShippingConfirmOrder(null)}
        order={shippingConfirmOrder}
        isLoading={updateStatusMutation.isPending}
        onConfirm={async (orderId, courierId, courierCode, trackingCode, location) => {
          try {
            // If courier is selected with a code, call the courier edge function to create consignment
            if (courierId && courierCode) {
              const order = shippingConfirmOrder;
              if (!order) return 'Order not found';

              const { data: { session } } = await supabase.auth.getSession();
              if (!session?.access_token) {
                return 'Login expired — please sign in again';
              }

              const supabaseUrl = BACKEND_URL;
              const response = await fetch(
                `${supabaseUrl}/functions/v1/courier/create-consignment`,
                {
                  method: 'POST',
                  headers: {
                    'Content-Type': 'application/json',
                    'Authorization': `Bearer ${session.access_token}`,
                  },
                  signal: AbortSignal.timeout(45000),
                  body: JSON.stringify({
                    order_id: orderId,
                    courier_code: courierCode,
                    recipient_name: order.customer_name,
                    recipient_phone: order.customer_phone,
                    recipient_address: order.customer_address,
                    amount_to_collect: order.total,
                    ...(location ? { location } : {}),
                  }),
                }
              );

              if (LIFECYCLE_3C_ENABLED) {
                // Booking never ships the order and never sends the "shipped" SMS; the courier's verified
                // pickup event does. Unclear answers go to Booking issues instead of being retried.
                const booking = (await response.json().catch(() => ({ success: false, error: 'Courier answer unreadable' }))) as BookingResponse;
                const t = bookingToast(booking);
                toast({ title: t.title, description: t.description, variant: t.destructive ? 'destructive' : undefined });
                queryClient.invalidateQueries({ queryKey: ['admin-orders'] });
                if (booking.outcome !== 'booked') return t.description;
                checkCourierStatusAfterBooking(orderId, queryClient);
                logActivity({ action: 'courier_booked', entityType: 'order', entityId: orderId, details: { courierId, consignment: booking.consignment_id } });
                setShippingConfirmOrder(null);
                return null;
              }

              if (!response.ok) {
                const errData = await response.json().catch(() => ({ error: 'Courier API error' }));
                const msg = errData.error || errData.message || `Courier error (${response.status})`;
                toast({ title: 'Courier error', description: msg, variant: 'destructive' });
                return msg;
              }

              const result = await response.json();
              toast({ title: 'Sent to the courier', description: `Tracking: ${result.tracking_code || 'N/A'}` });
              checkCourierStatusAfterBooking(orderId, queryClient);
            } else {
              // No courier API — just update DB directly
              const updates: { status: string; courier_id?: string; tracking_code?: string } = { status: 'shipped' };
              if (courierId) updates.courier_id = courierId;
              if (trackingCode) updates.tracking_code = trackingCode;

              const { error } = await supabase
                .from('orders')
                .update(updates)
                .eq('id', orderId);

              if (error) {
                toast({ title: 'Error', description: error.message, variant: 'destructive' });
                return error.message;
              }
            }

            queryClient.invalidateQueries({ queryKey: ['admin-orders'] });
            queryClient.invalidateQueries({ queryKey: ['admin-dashboard-summary'] });
            toast({ title: 'Order shipped successfully' });
            logActivity({ action: 'status_change', entityType: 'order', entityId: orderId, details: { status: 'shipped', courierId, trackingCode } });
            sendNotification.mutate({ order_id: orderId, new_status: 'shipped' });
            setShippingConfirmOrder(null);
            return null;
          } catch (err: any) {
            const msg = err?.name === 'TimeoutError' ? 'Courier did not respond in 45 seconds. Check the courier panel before retrying.' : (err?.message || 'Shipping failed');
            toast({ title: 'Error', description: msg, variant: 'destructive' });
            return msg;
          }
        }}
        onSkip={(orderId) => {
          updateStatusMutation.mutate({ id: orderId, status: 'shipped' as OrderStatus });
          setShippingConfirmOrder(null);
        }}
      />

      <WhatsAppInvoiceModal
        order={whatsappOrder}
        open={!!whatsappOrder}
        onOpenChange={(open) => !open && setWhatsappOrder(null)}
      />
      <CancelReasonDialog open={!!reasonCancelId} busy={updateStatusMutation.isPending}
        noteMinChars={teamSettings.requireNoteOnCancel ? teamSettings.minNoteChars : 0}
        onClose={() => setReasonCancelId(null)}
        onCancel={(reason, note) => {
          if (reasonCancelId) {
            updateStatusMutation.mutate({ id: reasonCancelId, status: 'cancelled', reason, note });
            // The customer's words also go into the order's note log.
            if (note) void supabase.functions.invoke('order-notes', { body: { action: 'add', order_id: reasonCancelId, kind: 'customer', body: `Cancelled: ${note}` } }).then(() => queryClient.invalidateQueries({ queryKey: ['order-notes', reasonCancelId] }));
          }
          setReasonCancelId(null);
        }} />
      {backNote && <StatusNoteDialog open orderId={backNote.id} title={backNote.title} minChars={teamSettings.minNoteChars}
        onClose={() => setBackNote(null)} onDone={() => { const run = backNote.run; setBackNote(null); run(); }} />}
    </AdminLayout>
  );
};

export default Orders;
