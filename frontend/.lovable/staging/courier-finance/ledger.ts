import { actualDeduction, type ActualChargeEvidence } from './finance';

export type Provider = 'steadfast' | 'pathao' | 'redx';
export interface ParcelCost {
  id: string; orderId: string; provider: Provider; accountId: string; consignmentId: string;
  estimate: number | null; estimateReference: string | null;
  charge: ActualChargeEvidence | null; revision: number; changed: boolean;
}
export interface FinanceOrder {
  id: string; number: string; productPrice: number; customerDeliveryCharge: number;
  /** Explicitly allocated receipt evidence only. Billing or COD alone is not collection. */
  collectedDeliveryCharge: number | null; area: string | null; parcels: ParcelCost[];
}
export const minor = (value: number) => Math.round(value * 100);
export const validMoney = (value: unknown): value is number => typeof value === 'number' && Number.isFinite(value) && value >= 0 && value <= 10_000_000;
const sum = (values: number[]) => values.reduce((s, n) => s + minor(n), 0) / 100;
export function orderFinance(order: FinanceOrder) {
  if (![order.productPrice, order.customerDeliveryCharge].every(validMoney)) throw new Error('invalid_order_amount');
  const costs = order.parcels.map(p => actualDeduction(p.charge));
  const confirmed = costs.filter((c): c is number => c !== null);
  const complete = costs.length > 0 && confirmed.length === costs.length;
  const actual = complete ? sum(confirmed) : null;
  const estimates = order.parcels.map(p => p.estimate);
  const estimate = estimates.length > 0 && estimates.every(validMoney) ? sum(estimates as number[]) : null;
  const difference = actual === null ? null : (minor(actual) - minor(order.customerDeliveryCharge)) / 100;
  return {
    productPrice: order.productPrice, customerDeliveryCharge: order.customerDeliveryCharge,
    actual, knownActualSubtotal: confirmed.length ? sum(confirmed) : null,
    pendingParcels: costs.length ? costs.length - confirmed.length : 1,
    estimate, absorbed: difference === null ? null : Math.max(difference, 0),
    surplus: difference === null ? null : Math.max(-difference, 0),
    /** User's requested product-only metric; NOT profit, settled cash or combined shipping revenue. */
    productRevenueAfterCourier: actual === null ? null : (minor(order.productPrice) - minor(actual)) / 100,
    variance: actual !== null && estimate !== null ? (minor(actual) - minor(estimate)) / 100 : null,
    changed: order.parcels.some(p => p.changed),
  };
}
export function monitor(orders: FinanceOrder[], abnormalAbove: number | null = null) {
  if (abnormalAbove !== null && !validMoney(abnormalAbove)) throw new Error('invalid_review_threshold');
  const rows = orders.map(order => ({ order, ...orderFinance(order) }));
  const complete = rows.filter(r => r.actual !== null);
  const collected = orders.map(o => o.collectedDeliveryCharge);
  return {
    rows, orderCount: rows.length, confirmedOrders: complete.length,
    customerDeliveryBilled: sum(orders.map(o => o.customerDeliveryCharge)),
    customerDeliveryCollected: collected.length > 0 && collected.every(validMoney) ? sum(collected as number[]) : null,
    /** Only confirmed parcel amounts, with coverage explicitly surfaced. */
    actualConfirmedSubtotal: rows.some(r => r.knownActualSubtotal !== null) ? sum(rows.map(r => r.knownActualSubtotal ?? 0)) : null,
    absorbedConfirmedOrders: complete.length ? sum(complete.map(r => r.absorbed ?? 0)) : null,
    surplusConfirmedOrders: complete.length ? sum(complete.map(r => r.surplus ?? 0)) : null,
    estimatedSubtotal: rows.some(r => r.estimate !== null) ? sum(rows.map(r => r.estimate ?? 0)) : null,
    estimatedOrders: rows.filter(r => r.estimate !== null).length,
    missingOrders: rows.filter(r => r.actual === null).length,
    changedOrders: rows.filter(r => r.changed).length,
    abnormalOrders: abnormalAbove === null ? null : rows.filter(r => r.actual !== null && r.actual > abnormalAbove).length,
    byProvider: (['steadfast','pathao','redx'] as Provider[]).map(provider => {
      const parcels = orders.flatMap(o => o.parcels.filter(p => p.provider === provider));
      const amounts = parcels.map(p => actualDeduction(p.charge)).filter((a): a is number => a !== null);
      return { provider, parcels: parcels.length, confirmed: amounts.length, actual: amounts.length ? sum(amounts) : null };
    }),
    byArea: [...new Set(orders.map(o => o.area ?? 'Unspecified'))].map(area => {
      const selected = rows.filter(r => (r.order.area ?? 'Unspecified') === area);
      const amounts = selected.map(r => r.actual).filter((a): a is number => a !== null);
      return { area, orders: selected.length, confirmed: amounts.length, actual: amounts.length ? sum(amounts) : null };
    }),
  };
}
export interface CostObservation {
  parcelId: string; eventKey: string; eventAt: string; source: ActualChargeEvidence['source'];
  evidenceReference: string; charge: ActualChargeEvidence;
}
/** Complete component snapshots; incomplete corrections never erase a confirmed inclusive total. */
export function acceptObservation(current: CostObservation | null, next: CostObservation) {
  const at = Date.parse(next.eventAt);
  if (!Number.isFinite(at) || !/(Z|[+-]\d\d:\d\d)$/.test(next.eventAt) || !next.eventKey.trim() || !next.evidenceReference.trim()) return 'invalid';
  if (next.source !== next.charge.source || next.evidenceReference !== next.charge.reference || next.eventAt !== next.charge.verifiedAt) return 'invalid';
  if (current && current.parcelId !== next.parcelId) return 'invalid';
  if (current?.eventKey === next.eventKey) return 'duplicate';
  if (current && at <= Date.parse(current.eventAt)) return at === Date.parse(current.eventAt) ? 'conflict' : 'stale';
  if (current && actualDeduction(current.charge) !== null && actualDeduction(next.charge) === null) return 'incomplete';
  return 'applied';
}
