import { currentLandingSlug } from '@/lib/landingSlug';
import { visitSourceForOrder } from '@/lib/orderSource';
import { supabase } from '@/integrations/supabase/client';
import type { CartItem } from '@/contexts/CartContext';
import type { ShippingZone } from '@/types/database';
import { checkoutMetaContextSnapshot } from '@/lib/metaConsent';
import { trackSavedOrder, rememberCompletedCustomer } from '@/lib/metaPixel';
import { endCheckoutSession } from '@/lib/metaCheckoutSession';
import { checkoutRequestEvent, guardPendingCheckout } from '@/lib/checkoutTelemetry';

const REQUEST_KEY = 'zabely_checkout_request_v1';

export interface OrderSubmissionInput {
  name: string;
  phone: string;
  address: string;
  notes?: string;
  shippingZone: ShippingZone;
  items: CartItem[];
  deviceId: string;
  requiresAdvancePayment: boolean;
  advancePaymentAmount: number;
  riskScore: number;
  isFlagged: boolean;
  /** Coupon from the ad link; the server checks it again. */
  couponCode?: string | null;
  /** The checkout add-on the customer ticked (Marketing → Offers); the server prices it from the offer. */
  bumpOfferId?: string | null;
}

export interface OrderSubmissionResult {
  orderId: string;
  orderNumber: string;
  customerId: string;
  formattedPhone: string;
  subtotal: number;
  shippingCost: number;
  total: number;
  idempotent?: boolean;
  orderPlacedEventId?: string;
  /** Set by place-order when it sends the server OrderPlaced copy itself. */
  metaServerOrderPlaced?: boolean;
  /** Set when this order's Purchase goes at placement: the page sends the browser copy. */
  metaPurchase?: boolean;
  contentIds?: string[];
  numItems?: number;
}

export class OrderSubmissionError extends Error {
  uncertain: boolean;
  errorCode?: string;
  earliest_retry_at?: string;
  time_window_hours?: number;
  max_orders?: number;

  constructor(payload: Record<string, unknown>) {
    super(String(payload.message || 'Failed to place order'));
    this.name = 'OrderSubmissionError';
    this.uncertain = payload.uncertain === true;
    this.errorCode = payload.error_code ? String(payload.error_code) : undefined;
    this.earliest_retry_at = payload.earliest_retry_at ? String(payload.earliest_retry_at) : undefined;
    this.time_window_hours = payload.time_window_hours ? Number(payload.time_window_hours) : undefined;
    this.max_orders = payload.max_orders ? Number(payload.max_orders) : undefined;
  }
}

let memoryRequestId: string | null = null;
const getRequestId = () => {
  if (memoryRequestId) return memoryRequestId;
  try {
    const existing = sessionStorage.getItem(REQUEST_KEY);
    if (existing) { memoryRequestId = existing; return existing; }
    const created = crypto.randomUUID();
    memoryRequestId = created;
    sessionStorage.setItem(REQUEST_KEY, created);
    return created;
  } catch {
    memoryRequestId ||= crypto.randomUUID();
    return memoryRequestId;
  }
};

export const clearOrderRequestId = () => {
  memoryRequestId = null;
  try { sessionStorage.removeItem(REQUEST_KEY); } catch {}
};

const invoke = async (body: Record<string, unknown>) => {
  const { data, error } = await supabase.functions.invoke('place-order', { body });
  if (error) {
    let payload: Record<string, unknown> = { message: error.message, uncertain: true };
    try {
      if (error.context instanceof Response) {
        payload = { ...await error.context.clone().json(), uncertain: error.context.status >= 500 };
      }
    } catch {}
    throw new OrderSubmissionError(payload);
  }
  if (!data?.success) throw new OrderSubmissionError(data || {});
  if (!data.orderId || !data.orderNumber || !data.customerId ||
      ![data.subtotal, data.shippingCost, data.total].every(v => typeof v === 'number' && Number.isFinite(v) && v >= 0)) {
    throw new OrderSubmissionError({ error_code: 'ORDER_OUTCOME_UNKNOWN', uncertain: true,
      message: 'Order confirmation is not verified yet. Retry to check the same order; it will not be duplicated.' });
  }
  return data as OrderSubmissionResult & { success: true };
};

let pendingSubmission: Promise<OrderSubmissionResult> | null = null;
export const submitStorefrontOrder = (input: OrderSubmissionInput): Promise<OrderSubmissionResult> => {
  if (pendingSubmission) return pendingSubmission;
  pendingSubmission = performSubmission(input).finally(() => { pendingSubmission = null; });
  return pendingSubmission;
};

const performSubmission = async (input: OrderSubmissionInput): Promise<OrderSubmissionResult> => {
  const requestId = getRequestId();
  let meta:ReturnType<typeof checkoutMetaContextSnapshot>=null;
  try{meta=checkoutMetaContextSnapshot(input);}catch{console.warn('Meta checkout context unavailable');}
  const sourceUrl=window.location.href;
  const landingSlug = currentLandingSlug();
  const body = {
    request_id: requestId,
    name: input.name,
    phone: input.phone,
    address: input.address,
    notes: input.notes || null,
    shipping_zone: input.shippingZone,
    items: input.items.map((item) => ({
      product_id: item.productId,
      quantity: item.quantity,
      size: item.size || null,
      color: item.color || null,
    })),
    device_id: input.deviceId || null,
    requires_advance_payment: input.requiresAdvancePayment,
    advance_payment_amount: input.advancePaymentAmount,
    risk_score: input.riskScore,
    is_flagged: input.isFlagged,
    ...(input.couponCode ? { coupon_code: input.couponCode } : {}),
    ...(input.bumpOfferId ? { bump_offer_id: input.bumpOfferId } : {}),
    meta_context: meta,
    // Placed on a landing page (/lp/<slug>): the order remembers which one.
    ...(landingSlug ? { landing_slug: landingSlug } : {}),
    // Which ad / link brought the visitor (tags only, no personal data): the admin sees the order's source.
    source: visitSourceForOrder(),
  };

  // Real measured submission latency, so slow orders can be diagnosed from field
  // data instead of guessed at. No customer data is recorded — duration only.
  const startedAt = performance.now();
  const releaseGuard = guardPendingCheckout(startedAt);
  checkoutRequestEvent('request_started');
  const report = (outcome: 'purchase_success' | 'purchase_failure') => {
    const ms = Math.round(performance.now() - startedAt);
    try {
      console.info(`[checkout] ${outcome} in ${ms}ms`);
      sessionStorage.setItem('zabely_last_order_ms', String(ms));
    } catch {}
  };

  // Keep the original request eligible to win after starting a retry. Previously
  // its response was discarded at 8s, forcing customers to wait for the retry.
  let retryTimer: ReturnType<typeof setTimeout> | undefined;
  let deadlineTimer: ReturnType<typeof setTimeout> | undefined;
  const original = invoke(body);
  const completion = new Promise<OrderSubmissionResult>((resolve, reject) => {
    let retryStarted = false;
    let failures = 0;
    let settled = false;
    const accepted = (saved: OrderSubmissionResult) => { settled = true; resolve(saved); };
    const retry = () => {
      if (settled || retryStarted) return;
      retryStarted = true;
      checkoutRequestEvent('retry_started', performance.now() - startedAt);
      invoke(body).then(accepted, failed);
    };
    const failed = (error: unknown) => {
      failures += 1;
      const uncertain = !(error instanceof OrderSubmissionError) || error.uncertain;
      // A rejected backup cannot discard an original request that may still commit.
      if (!uncertain && !retryStarted) { settled = true; reject(error); return; }
      if (!retryStarted) retry();
      else if (failures === 2) { settled = true; reject(new OrderSubmissionError({
        error_code: 'ORDER_OUTCOME_UNKNOWN', uncertain: true,
        message: 'We could not verify whether your order was saved. Retry to check the same order; do not start a new order.',
      })); }
    };
    original.then(accepted, failed);
    retryTimer = setTimeout(retry, 8_000);
    deadlineTimer = setTimeout(() => { settled = true; reject(new OrderSubmissionError({
      error_code: 'ORDER_OUTCOME_UNKNOWN', uncertain: true,
      message: 'Confirmation is taking longer than expected. Retry to check the same order; it will not be duplicated.',
    })); }, 20_000);
  });
  try {
    const result = await completion;
    report('purchase_success');
    checkoutRequestEvent('acknowledged', performance.now() - startedAt);
    void trackSavedOrder({ orderId: result.orderId, orderNumber: result.orderNumber, total: result.total, contentIds: result.contentIds||[...new Set(input.items.map((i) => i.productId))], numItems: result.numItems??input.items.reduce((n, i) => n + i.quantity, 0), sourceUrl, customer:input, serverOwned: result.metaServerOrderPlaced === true, purchase: result.metaPurchase === true }).catch(() => {});
    void rememberCompletedCustomer(input).catch(() => {});
    // Lets an offer popup leave past buyers out (the server's returning-customer cookie is not readable here).
    try { localStorage.setItem('zb_has_ordered', '1'); } catch { /* private mode */ }
    endCheckoutSession();
    return result;
  } catch (error) {
    report('purchase_failure');
    checkoutRequestEvent(error instanceof OrderSubmissionError && error.uncertain ? 'outcome_unknown' : 'rejected', performance.now() - startedAt);
    throw error;
  } finally {
    clearTimeout(retryTimer);
    clearTimeout(deadlineTimer);
    releaseGuard();
  }
};
