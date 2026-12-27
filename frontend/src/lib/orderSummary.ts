import { startOfDay, endOfDay } from '@/lib/bdDate';
import { WORK_STAGES, type StageOrder } from '@/lib/workStages';
import { matchesAssignee } from '@/lib/orderTeam';
import { FOLLOW_UP_ENABLED, LIFECYCLE_3C_ENABLED } from '@/lib/lifecycleFeature';

/**
 * Light columns for every live order. One small request returns exact tab and
 * work-stage counts up front, so counters never step through "50+ → 100+ → 115"
 * while the full order rows keep loading in the background.
 */
export const ORDER_SUMMARY_COLUMNS =
  'id, order_number, customer_name, customer_phone, status, advance_payment_status, created_at, delivered_at, packing_status, booking_status, return_status, consignment_id, landing_slug, src_channel, utm_campaign, utm_term, utm_content, assigned_to, assigned_name, first_contact_at'
  + (LIFECYCLE_3C_ENABLED || FOLLOW_UP_ENABLED ? ', call_status, follow_up_at' : '');

export const ORDER_SUMMARY_BATCH = 1000;

export interface OrderSummaryRow extends StageOrder {
  id: string;
  order_number: string;
  customer_name: string;
  customer_phone: string;
  advance_payment_status?: string | null;
  landing_slug?: string | null;
  /** Where the order came from (see lib/orderSource.ts) and its ad tags: campaign / ad set (utm_term) / ad (utm_content). */
  src_channel?: string | null;
  utm_campaign?: string | null;
  utm_term?: string | null;
  utm_content?: string | null;
  /** Order team: who it is assigned to, and when staff first touched it (stops the call timer). */
  assigned_to?: string | null;
  assigned_name?: string | null;
  first_contact_at?: string | null;
  created_at: string;
  /** When the order became delivered / partly delivered (set by the server). */
  delivered_at?: string | null;
}

export interface OrderFilters {
  search: string;
  status: string;
  advancePayment: string;
  stage: string;
  /** A source channel ("facebook_ad", …), or "all". Orders with no source count as "direct". */
  source?: string;
  /** "all", "me", "none" (unassigned) or a staff member's id; `me` is the signed-in staff member's id. */
  assignee?: string;
  me?: string;
  start?: Date;
  end?: Date;
}

// Bangladesh calendar days, whatever the device time zone.
const dayStart = (d: Date) => startOfDay(d);
const dayEnd = (d: Date) => endOfDay(d);

/** Same rule for the visible Active rows and the Active counters. */
export function matchesActiveOrderFilters(order: OrderSummaryRow, f: OrderFilters): boolean {
  if (order.status === 'abandoned') return false;
  const q = f.search.toLowerCase();
  const matchesSearch = !q
    || order.order_number.toLowerCase().includes(q)
    || order.customer_name.toLowerCase().includes(q)
    || order.customer_phone.includes(f.search)
    // the search box also finds an order by its campaign, ad set or ad name
    || [order.utm_campaign, order.utm_term, order.utm_content].some((v) => !!v && v.toLowerCase().includes(q));
  if (!matchesSearch) return false;
  if (f.source && f.source !== 'all' && (order.src_channel || 'direct') !== f.source) return false;
  if (!matchesAssignee(order, f.assignee, f.me)) return false;
  if (f.status !== 'all' && order.status !== f.status) return false;
  if (f.advancePayment !== 'all' && order.advance_payment_status !== f.advancePayment) return false;
  // In the Delivered / Partial delivered views the date range means the day it was delivered,
  // not the day it was ordered. Older rows without a delivered date fall back to the order date.
  const byDelivery = f.stage === 'delivered' || f.stage === 'partial' || f.status === 'delivered' || f.status === 'partial_delivered';
  const created = new Date(byDelivery ? (order.delivered_at || order.created_at) : order.created_at);
  if (f.start && created < dayStart(f.start)) return false;
  if (f.end && created > dayEnd(f.end)) return false;
  const stage = WORK_STAGES.find((s) => s.key === f.stage) ?? WORK_STAGES[0];
  return stage.match(order);
}

export interface OrderCounts {
  active: number;
  incomplete: number;
  stages: Record<string, number>;
}

export function countOrders(rows: readonly OrderSummaryRow[], f: OrderFilters): OrderCounts {
  const stages: Record<string, number> = Object.fromEntries(WORK_STAGES.map((s) => [s.key, 0]));
  let active = 0;
  let incomplete = 0;
  for (const row of rows) {
    if (row.status === 'abandoned') { incomplete += 1; continue; }
    // Each queue count uses the same search/status/payment/date filters as the list it opens.
    for (const s of WORK_STAGES) if (matchesActiveOrderFilters(row, { ...f, stage: s.key })) stages[s.key] += 1;
    if (matchesActiveOrderFilters(row, f)) active += 1;
  }
  return { active, incomplete, stages };
}
