/**
 * Centralized order lifecycle configuration.
 *
 * Single source of truth for every status comparison in the app. Every module
 * (dashboard, reports, inventory, courier, notifications, admin, customer
 * portal, accounting, analytics) MUST import from this file — never hardcode
 * status literals.
 *
 * Lifecycle diagram:
 *
 *     [pending] ──confirm──▶ [confirmed] ──ship──▶ [shipped] ──deliver──▶ [delivered]
 *         │                       │                    │                       │
 *         │                       │                    │                       │
 *         ├──cancel──▶ [cancelled] ◀───────────────────┘                       │
 *         │                                                                    │
 *         ├──abandon──▶ [abandoned]                                             │
 *         │                                                                    │
 *         └──────────────────────────── return ──────────────────────▶ [returned]
 *
 * A "sale" is realized once an order leaves `pending` for the confirmed
 * lifecycle (confirmed → shipped → delivered). Cancelled / returned /
 * abandoned orders are excluded from revenue, profit and dashboard KPIs.
 */
import type { OrderStatus } from '@/types/database';

// ────────────────────────────────────────────────────────────────────────────
// Primary groups
// ────────────────────────────────────────────────────────────────────────────

/** Every valid order status (mirror of the DB enum). */
export const ALL_ORDER_STATUSES: OrderStatus[] = [
  'pending',
  'confirmed',
  'shipped',
  'delivered',
  'cancelled',
  'returned',
  // Courier reported only part of the parcel delivered: not a completed delivery, not paid, not a sale.
  'partial_delivered',
  'abandoned',
];

/** Awaiting confirmation. Not a sale yet. */
export const PENDING_STATUSES: OrderStatus[] = ['pending'];

/** Statuses that count as a realized sale (revenue / profit / AOV / charts). */
export const SALE_STATUSES: OrderStatus[] = ['confirmed', 'shipped', 'delivered'];

/** In-flight orders (not closed, not abandoned). */
export const ACTIVE_STATUSES: OrderStatus[] = ['pending', 'confirmed', 'shipped'];

/** Being fulfilled — confirmed but not yet delivered/closed. */
export const FULFILLMENT_STATUSES: OrderStatus[] = ['confirmed', 'shipped'];

/** Terminal states — no further status transitions expected. */
export const CLOSED_STATUSES: OrderStatus[] = [
  'delivered',
  'cancelled',
  'returned',
  'abandoned',
];

/** Failed orders — never fulfilled. */
export const FAILED_STATUSES: OrderStatus[] = ['cancelled', 'abandoned'];

/** Returned by customer. */
export const RETURNED_STATUSES: OrderStatus[] = ['returned'];

/** Eligible for refund (revenue was recognized, then reversed). */
export const REFUNDABLE_STATUSES: OrderStatus[] = ['cancelled', 'returned'];

/** Successful deliveries. */
export const DELIVERY_SUCCESS_STATUSES: OrderStatus[] = ['delivered'];

// ────────────────────────────────────────────────────────────────────────────
// Derived / workflow groups
// ────────────────────────────────────────────────────────────────────────────

/** Statuses that must NOT contribute to sales/revenue/profit metrics. */
export const NON_SALE_STATUSES: OrderStatus[] = [
  'pending',
  'cancelled',
  'returned',
  'abandoned',
];

/** Orders that can still be shipped (assign courier / consignment). */
export const CAN_SHIP_STATUSES: OrderStatus[] = ['pending', 'confirmed'];

/** Denominator for delivery-success rate. */
export const SHIPPED_OR_LATER_STATUSES: OrderStatus[] = ['shipped', 'delivered'];

/** Duplicate-order check: existing orders in these states never raise a warning. */
export const NO_DUPLICATE_WARNING_STATUSES: OrderStatus[] = ['delivered', 'abandoned'];

/** Duplicate-order check: existing orders in these states raise a "cancelled" warning. */
export const CANCELLED_DUPLICATE_STATUSES: OrderStatus[] = ['cancelled', 'returned'];

/** Statuses that participate in customer courier-history reputation scoring. */
export const REPUTATION_INCLUDED_STATUSES: OrderStatus[] = [
  'confirmed',
  'shipped',
  'delivered',
  'cancelled',
  'returned',
];

/** Timeline / stepper order for status progression display. */
export const TIMELINE_ORDER: OrderStatus[] = ['pending', 'confirmed', 'shipped', 'delivered'];

/** Default statuses used by SMS notification triggers. */
export const DEFAULT_SMS_NOTIFY_STATUSES: OrderStatus[] = ['pending', 'confirmed', 'shipped', 'delivered', 'cancelled', 'returned'];

// ────────────────────────────────────────────────────────────────────────────
// Predicates
// ────────────────────────────────────────────────────────────────────────────

const has = (list: OrderStatus[], status?: string | null): boolean =>
  !!status && (list as string[]).includes(status);

export const isSaleStatus = (s?: string | null) => has(SALE_STATUSES, s);
export const isPendingStatus = (s?: string | null) => s === 'pending';
export const isDeliveredStatus = (s?: string | null) => s === 'delivered';
export const isActiveStatus = (s?: string | null) => has(ACTIVE_STATUSES, s);
export const isFulfillmentStatus = (s?: string | null) => has(FULFILLMENT_STATUSES, s);
export const isClosedStatus = (s?: string | null) => has(CLOSED_STATUSES, s);
export const isFailedStatus = (s?: string | null) => has(FAILED_STATUSES, s);
export const isReturnedStatus = (s?: string | null) => s === 'returned';
export const isRefundableStatus = (s?: string | null) => has(REFUNDABLE_STATUSES, s);
export const isCancelledOrReturned = (s?: string | null) => has(CANCELLED_DUPLICATE_STATUSES, s);
export const canShip = (s?: string | null) => has(CAN_SHIP_STATUSES, s);
export const countsForReputation = (s?: string | null) => has(REPUTATION_INCLUDED_STATUSES, s);

// ────────────────────────────────────────────────────────────────────────────
// Filter helpers
// ────────────────────────────────────────────────────────────────────────────

export const filterSaleOrders = <T extends { status?: string | null }>(orders: T[]): T[] =>
  orders.filter((o) => isSaleStatus(o.status));

export const filterPendingOrders = <T extends { status?: string | null }>(orders: T[]): T[] =>
  orders.filter((o) => isPendingStatus(o.status));

export const filterActiveOrders = <T extends { status?: string | null }>(orders: T[]): T[] =>
  orders.filter((o) => isActiveStatus(o.status));
