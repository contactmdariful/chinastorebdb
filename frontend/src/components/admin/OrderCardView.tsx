import { Badge } from '@/components/ui/badge';
import LandingBadge from '@/components/admin/orders/LandingBadge';
import SourceBadge from '@/components/admin/orders/SourceBadge';
import OrderLockBadge from '@/components/admin/orders/OrderLockBadge';
import OrderRowTeam from '@/components/admin/orders/OrderRowTeam';
import RiskBadge from '@/components/admin/orders/RiskBadge';
import type { OrderRiskInfo } from '@/lib/orderRisk';
import PhoneLink from '@/components/admin/PhoneLink';
import { taka, type FinanceOrderRow } from '@/hooks/useFinance';
import OrderActionsMenu from '@/components/admin/orders/OrderActionsMenu';
import ConsignmentLine from '@/components/admin/orders/ConsignmentLine';
import { Button } from '@/components/ui/button';
import { Card, CardContent } from '@/components/ui/card';
import { Checkbox } from '@/components/ui/checkbox';
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from '@/components/ui/select';
import { cn } from '@/lib/utils';
import { Order, OrderStatus, AdvancePaymentStatus } from '@/types/database';
import { ALL_ORDER_STATUSES } from '@/lib/orderLifecycle';
import { CreditCard, AlertTriangle, Truck, Check, Send, Loader2 } from 'lucide-react';
import { format } from '@/lib/bdDate';
import OrderProductSummary from './OrderProductSummary';
import CourierRatingSummary from './CourierRatingSummary';
import ReturningCustomerBadge from './orders/ReturningCustomerBadge';
import type { CustomerCounts } from '@/lib/customerLookup';
import { courierPhone, type CourierCacheRow } from '@/lib/adminCourier';
import type { OrderProductPreview } from '@/lib/adminOrderProducts';
import type { CourierListDisplay } from '@/lib/courierListStage';

const ORDER_STATUSES: OrderStatus[] = ALL_ORDER_STATUSES;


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

import OrderStatusCell from '@/components/admin/orders/OrderStatusCell';
import type { ActionContext, StatusAction, TransitionOrder } from '@/lib/orderTransitions';

interface OrderCardViewProps {
  courierDisplayMap?: Map<string, CourierListDisplay>;
  courierLoading?: boolean;
  courierError?: boolean;
  statusCtx?: ActionContext;
  busyOrderIds?: Set<string>;
  onStatusAction?: (order: TransitionOrder, action: StatusAction) => void;
  orders: Order[];
  selectedOrderIds: Set<string>;
  onToggleSelection: (id: string) => void;
  onViewOrder: (order: Order) => void;
  onDeleteOrder: (id: string) => void;
  onStatusChange: (id: string, status: OrderStatus) => void;
  onConfirmPayment?: (order: Order) => void;
  onResendRetryLink?: (order: Order) => void;
  onShippingConfirm?: (order: Order) => void;
  onWhatsAppShare?: (order: Order) => void;
  /** ⋮ menu actions and the customer shortcut. */
  onQuickEdit?: (order: Order) => void;
  onPrintLabel?: (order: Order) => void;
  onPrintInvoice?: (order: Order) => void;
  resendingRetryLink?: string | null;
  ratingMap?: Map<string, CourierCacheRow>;
  historyOf?: (phone: string) => CustomerCounts | undefined;
  ratingsLoading?: boolean;
  ratingLoadingFor?: (phone: string) => boolean;
  ratingsError?: boolean;
  onRatingDetails?: (phone: string) => void;
  productMap?: Map<string, OrderProductPreview[]>;
  productsLoading?: boolean;
  productsError?: boolean;
  /** Accounting staff: money rows (cost, courier, COD fee, profit) by order id. */
  financeMap?: Map<string, FinanceOrderRow>;
  /** Staff risk advice by order id (yellow / red get a badge). */
  riskMap?: Record<string, OrderRiskInfo>;
}

const OrderCardView = ({
  orders,
  selectedOrderIds,
  onToggleSelection,
  onViewOrder,
  onDeleteOrder,
  onStatusChange,
  onConfirmPayment,
  onResendRetryLink,
  onShippingConfirm,
  onWhatsAppShare,
  onQuickEdit,
  onPrintLabel,
  onPrintInvoice,
  resendingRetryLink,
  ratingMap,
  historyOf,
  ratingsLoading,
  ratingLoadingFor,
  ratingsError,
  onRatingDetails,
  productMap,
  productsLoading,
  productsError,
  financeMap,
  statusCtx,
  busyOrderIds,
  onStatusAction,
  courierDisplayMap,
  courierLoading,
  courierError,
  riskMap,
}: OrderCardViewProps) => {
  return (
    <div className="space-y-3">
      {orders.map((order) => {
        const isPendingAdvancePayment = order.advance_payment_status === 'pending';
        const isFailedAdvancePayment = order.advance_payment_status === 'failed';
        const needsPaymentAction = isPendingAdvancePayment || isFailedAdvancePayment;
        const fraud = ratingMap?.get(courierPhone(order.customer_phone));

        return (
          <Card
            key={order.id}
            className={cn(
              'overflow-hidden',
              selectedOrderIds.has(order.id) && 'ring-2 ring-primary',
              isPendingAdvancePayment && 'border-l-4 border-l-orange-500',
              isFailedAdvancePayment && 'border-l-4 border-l-red-500'
            )}
          >
            <CardContent className="p-4 space-y-3">
              {/* Top row: checkbox, order#, date */}
              <div className="flex items-start justify-between gap-2">
                <div className="flex items-center gap-3">
                  <Checkbox
                    checked={selectedOrderIds.has(order.id)}
                    onCheckedChange={() => onToggleSelection(order.id)}
                  />
                  <div>
                    <div className="flex items-center gap-2 flex-wrap">
                      <span className="font-semibold text-sm">#{order.order_number}</span>
                      <LandingBadge slug={(order as any).landing_slug} /><SourceBadge order={order as any} />
                      <OrderLockBadge orderId={order.id} /><OrderRowTeam order={order as never} /><RiskBadge risk={riskMap?.[order.id]} />
                      {isPendingAdvancePayment && (
                        <Badge variant="destructive" className="text-[10px] animate-pulse gap-1">
                          <CreditCard className="h-3 w-3" /> Payment Due
                        </Badge>
                      )}
                      {order.is_flagged && <AlertTriangle className="h-3.5 w-3.5 text-yellow-500" />}
                      {order.consignment_id && <Truck className="h-3.5 w-3.5 text-purple-500" />}
                    </div>
                    {order.consignment_id && <ConsignmentLine id={order.consignment_id} tracking={order.tracking_code} />}
                    <p className="text-xs text-muted-foreground mt-0.5">
                      {format(new Date(order.created_at), 'dd MMM yyyy, hh:mm a')}
                    </p>
                  </div>
                </div>
                <span className="text-base font-bold text-primary whitespace-nowrap">৳{order.total}</span>
              </div>

              {/* Customer info */}
              <div className="flex items-center justify-between gap-2">
                <div className="min-w-0">
                  <button type="button" className="block max-w-full text-left" onClick={() => (onQuickEdit ?? onViewOrder)(order)} title="Quick edit">
                    <p className="text-sm font-medium truncate hover:underline">{order.customer_name}</p>
                  </button>
                  <div className="text-sm"><PhoneLink phone={order.customer_phone} /></div>
                  <CourierRatingSummary row={fraud} loading={ratingLoadingFor ? ratingLoadingFor(order.customer_phone) : ratingsLoading} error={ratingsError} onDetails={() => onRatingDetails?.(order.customer_phone)} />
                  <ReturningCustomerBadge counts={historyOf?.(order.customer_phone)} status={order.status} />
                  {order.customer_address && (
                    <p className="text-xs text-muted-foreground truncate">{order.customer_address}</p>
                  )}
                </div>
                <Badge variant="outline" className="capitalize text-[10px] shrink-0">
                  {order.shipping_zone.replace('_', ' ')}
                </Badge>
              </div>

              <OrderProductSummary items={productMap?.get(order.id) ?? []} loading={productsLoading} error={productsError} />

              {(() => {
                const f = financeMap?.get(order.id);
                if (!f || f.kind === 'other') return null;
                const p = f.profit ?? 0;
                return (
                  <div className="flex flex-wrap gap-x-3 gap-y-0.5 rounded-md bg-muted/50 px-2 py-1.5 text-xs tabular-nums">
                    {Number(order.shipping_cost) > 0 && <span>Delivery {taka(order.shipping_cost)}</span>}
                    {f.kind !== 'returned' && <span>Cost −{taka(f.goods_cost + f.extra_cost)}</span>}
                    {f.courier_charge != null && <span>Courier −{taka(f.courier_charge)}{f.courier_charge_known ? '' : '*'}</span>}
                    {f.cod_charge > 0 && <span>COD −{taka(f.cod_charge)}</span>}
                    <span className={cn('font-semibold', p < 0 ? 'text-red-600' : 'text-emerald-600')}>
                      {f.kind === 'returned' ? 'Loss' : f.expected ? 'Profit (exp.)' : 'Profit'} {p < 0 ? '−' : ''}{taka(Math.abs(p))}
                    </span>
                  </div>
                );
              })()}

              {/* Advance payment badge */}
              {order.advance_payment_status !== 'not_required' && (
                <Badge variant="outline" className={cn("text-xs", advancePaymentStatusColors[order.advance_payment_status])}>
                  Advance: {advancePaymentStatusLabels[order.advance_payment_status]}
                </Badge>
              )}

              {/* Bottom row: status + actions */}
              <div className="flex flex-wrap items-center justify-between gap-2 pt-2 border-t">
                {statusCtx && onStatusAction ? (
                  <OrderStatusCell compact order={order as unknown as TransitionOrder} ctx={statusCtx} busy={!!busyOrderIds?.has(order.id)} onAction={onStatusAction}
                    courierDisplay={courierDisplayMap?.get(order.id)} courierLoading={courierLoading} courierError={courierError} />
                ) : (
                  <span className={cn('rounded px-2 py-1 text-xs', statusColors[order.status])}>{STATUS_LABELS[order.status]}</span>
                )}

                <div className="flex flex-wrap items-center gap-1">
                  {isFailedAdvancePayment && onResendRetryLink && (
                    <Button variant="ghost" size="icon" className="h-8 w-8 text-orange-600" onClick={() => onResendRetryLink(order)} disabled={resendingRetryLink === order.id}>
                      {resendingRetryLink === order.id ? <Loader2 className="h-4 w-4 animate-spin" /> : <Send className="h-4 w-4" />}
                    </Button>
                  )}
                  {needsPaymentAction && onConfirmPayment && (
                    <Button variant="ghost" size="icon" className="h-8 w-8 text-green-600" onClick={() => onConfirmPayment(order)}>
                      <Check className="h-4 w-4" />
                    </Button>
                  )}
                  <OrderActionsMenu orderNumber={order.order_number} canLabel={!!order.consignment_id}
                    onView={() => onViewOrder(order)} onQuickEdit={() => (onQuickEdit ?? onViewOrder)(order)}
                    onWhatsApp={onWhatsAppShare ? () => onWhatsAppShare(order) : undefined}
                    onLabel={() => onPrintLabel?.(order)} onInvoice={() => onPrintInvoice?.(order)} onDelete={() => onDeleteOrder(order.id)} />
                </div>
              </div>
            </CardContent>
          </Card>
        );
      })}
    </div>
  );
};

export default OrderCardView;
