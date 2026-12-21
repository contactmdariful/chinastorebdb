import { describe, it, expect } from 'vitest';
import { actualDeduction, parcelFinance, type ActualChargeEvidence, type FinanceInput } from '../../.lovable/staging/courier-finance/finance';

const charge = (extra: Partial<ActualChargeEvidence> = {}): ActualChargeEvidence => ({
  source: 'api', reference: 'synthetic-parcel-1', verifiedAt: '2026-11-22T06:00:00Z',
  totalDeduction: 120, delivery: 110, codFee: 10, returnCharge: 0, tax: 0, other: 0, componentsComplete: true, ...extra,
});
const input = (extra: Partial<FinanceInput> = {}): FinanceInput => ({
  orderTotal: 1000, confirmedAdvance: 200, customerDeliveryCharge: 0, collectedCod: 800,
  actualPaid: null, reconciledAdjustment: 0, charge: charge(), ...extra,
});
describe('verified courier amounts, independent of profit and order payment status', () => {
  it('free delivery: 1000 total minus 200 advance books 800 COD; 120 deduction leaves 680 receivable, not paid', () => {
    expect(parcelFinance(input())).toMatchObject({ bookedCod: 800, actualDeduction: 120, netReceivable: 680, actualPaid: null, unsettled: null, businessBorneDelivery: 110 });
  });
  it('inclusive provider deduction is not added to its components twice', () => {
    expect(actualDeduction(charge())).toBe(120);
  });
  it('missing actual cost is unknown even with customer charge 130', () => {
    expect(parcelFinance(input({ customerDeliveryCharge: 130, charge: null }))).toMatchObject({ actualDeduction: null, netReceivable: null, businessBorneDelivery: null });
  });
  it('only complete verified components can substitute for an inclusive total', () => {
    expect(actualDeduction(charge({ totalDeduction: null }))).toBe(120);
    expect(actualDeduction(charge({ totalDeduction: null, tax: null }))).toBeNull();
    expect(actualDeduction(charge({ totalDeduction: null, componentsComplete: false }))).toBeNull();
  });
  it('negative inclusive cost must not silently fall back to components', () => {
    expect(actualDeduction(charge({ totalDeduction: -1 }))).toBeNull();
  });
  it('unverified charge or missing collection cannot establish a net balance', () => {
    expect(actualDeduction(charge({ reference: '' }))).toBeNull();
    expect(actualDeduction(charge({ verifiedAt: 'invalid' }))).toBeNull();
    expect(parcelFinance(input({ collectedCod: null }))?.netReceivable).toBeNull();
  });
  it('partial collection uses actual 400, not booked COD 800', () => {
    expect(parcelFinance(input({ collectedCod: 400 }))?.netReceivable).toBe(280);
  });
  it('confirmed payout 500 leaves 180 unsettled, not a full-paid order', () => {
    expect(parcelFinance(input({ actualPaid: 500 }))).toMatchObject({ netReceivable: 680, actualPaid: 500, unsettled: 180 });
  });
  it('paid customer delivery reduces business-borne delivery without altering courier deduction', () => {
    expect(parcelFinance(input({ customerDeliveryCharge: 80 }))).toMatchObject({ actualDeduction: 120, businessBorneDelivery: 30 });
    expect(parcelFinance(input({ customerDeliveryCharge: 130 }))?.businessBorneDelivery).toBe(0);
  });
  it('return with explicit zero collection and verified 120 cost yields -120, not invented doubled charge', () => {
    expect(parcelFinance(input({ collectedCod: 0, charge: charge({ delivery: 0, returnCharge: 120, codFee: 0 }) }))?.netReceivable).toBe(-120);
  });
  it('invalid advance cannot book more or negative COD', () => {
    expect(parcelFinance(input({ confirmedAdvance: 1001 }))).toBeNull();
    expect(parcelFinance(input({ confirmedAdvance: -1 }))).toBeNull();
  });
});