/** Read-only courier accounting. Unknown actual amounts stay unknown; no order/payment writes. */
export type EvidenceSource = 'api' | 'webhook' | 'statement' | 'staff';
export interface ActualChargeEvidence {
  source: EvidenceSource;
  reference: string;
  verifiedAt: string;
  /** Provider's inclusive total; never add the component amounts to it again. */
  totalDeduction: number | null;
  delivery: number | null;
  codFee: number | null;
  returnCharge: number | null;
  tax: number | null;
  other: number | null;
  /** True only when all deduction components are supplied, including explicit zeroes. */
  componentsComplete: boolean;
}
const cents = (v: number) => Math.round(v * 100);
const known = (v: unknown): v is number => typeof v === 'number' && Number.isFinite(v) && v >= 0 && v <= 10_000_000;
export function actualDeduction(e: ActualChargeEvidence | null): number | null {
  if (!e || !['api', 'webhook', 'statement', 'staff'].includes(e.source) || !e.reference.trim() || !Number.isFinite(Date.parse(e.verifiedAt))) return null;
  if (e.totalDeduction !== null) return known(e.totalDeduction) ? cents(e.totalDeduction) / 100 : null;
  const parts = [e.delivery, e.codFee, e.returnCharge, e.tax, e.other];
  if (!e.componentsComplete || !parts.every(known)) return null;
  return parts.reduce((sum, v) => sum + cents(v), 0) / 100;
}
export interface FinanceInput {
  orderTotal: number;
  confirmedAdvance: number;
  customerDeliveryCharge: number;
  collectedCod: number | null;
  actualPaid: number | null;
  /** Verified refund/adjustment already reconciled to the courier, not an estimate. */
  reconciledAdjustment: number;
  charge: ActualChargeEvidence | null;
}
export function parcelFinance(input: FinanceInput) {
  const { orderTotal, confirmedAdvance, customerDeliveryCharge, collectedCod, actualPaid, reconciledAdjustment, charge } = input;
  if (![orderTotal, confirmedAdvance, customerDeliveryCharge].every(known) || confirmedAdvance > orderTotal || !Number.isFinite(reconciledAdjustment)) return null;
  const deduction = actualDeduction(charge);
  const netReceivable = known(collectedCod) && deduction !== null
    ? (cents(collectedCod) - cents(deduction) + cents(reconciledAdjustment)) / 100 : null;
  return {
    bookedCod: (cents(orderTotal) - cents(confirmedAdvance)) / 100,
    actualDeduction: deduction,
    netReceivable,
    actualPaid: known(actualPaid) ? cents(actualPaid) / 100 : null,
    unsettled: netReceivable !== null && known(actualPaid) ? (cents(netReceivable) - cents(actualPaid)) / 100 : null,
    businessBorneDelivery: known(charge?.delivery) ? Math.max(cents(charge.delivery) - cents(customerDeliveryCharge), 0) / 100 : null,
  };
}