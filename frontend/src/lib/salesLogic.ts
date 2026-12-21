/**
 * @deprecated Import from `@/lib/orderLifecycle` instead.
 * This module is retained as a thin re-export for backward compatibility.
 */
export {
  SALE_STATUSES,
  PENDING_STATUSES,
  NON_SALE_STATUSES,
  DELIVERY_SUCCESS_STATUSES as DELIVERED_STATUSES,
  SHIPPED_OR_LATER_STATUSES,
  isSaleStatus,
  isPendingStatus,
  isDeliveredStatus,
  filterSaleOrders,
  filterPendingOrders,
} from '@/lib/orderLifecycle';
