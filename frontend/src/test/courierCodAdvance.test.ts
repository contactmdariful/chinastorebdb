import { describe, expect, it } from 'vitest';
import { computeCourierCod } from '@/lib/courierOps';

const pay = (amount: unknown, status = 'completed', transaction_id: string | null = null, id = Math.random().toString()) => ({ amount, status, transaction_id, id });

describe('Courier COD = order total - confirmed advance', () => {
  it('zero advance: COD is the full total', () => {
    expect(computeCourierCod(1500, [])).toEqual({ advancePaid: 0, courierCod: 1500 });
  });
  it('partial advance', () => {
    expect(computeCourierCod(1500, [pay(500, 'completed', 'T1')])).toEqual({ advancePaid: 500, courierCod: 1000 });
  });
  it('full advance: COD is zero', () => {
    expect(computeCourierCod(1500, [pay(1500, 'completed', 'T1')])).toEqual({ advancePaid: 1500, courierCod: 0 });
  });
  it('multiple confirmed advances are summed', () => {
    expect(computeCourierCod(2000, [pay(300, 'completed', 'T1'), pay(200, 'paid', 'T2')])).toEqual({ advancePaid: 500, courierCod: 1500 });
  });
  it('duplicate records of one transaction count once', () => {
    expect(computeCourierCod(2000, [pay(300, 'completed', 'T1'), pay(300, 'completed', 'T1')])).toEqual({ advancePaid: 300, courierCod: 1700 });
  });
  it('unconfirmed attempts and invalid amounts are ignored', () => {
    expect(computeCourierCod(1000, [pay(400, 'pending', 'T1'), pay(400, 'failed', 'T2'), pay(-50), pay('abc'), pay(0)])).toEqual({ advancePaid: 0, courierCod: 1000 });
  });
  it('advance above the total never makes COD negative', () => {
    expect(computeCourierCod(1000, [pay(1200, 'completed', 'T1')])).toEqual({ advancePaid: 1000, courierCod: 0 });
  });
  it('order advance counts only when marked paid and no payment record exists', () => {
    expect(computeCourierCod(1000, [], { status: 'paid', amount: 250 })).toEqual({ advancePaid: 250, courierCod: 750 });
    expect(computeCourierCod(1000, [], { status: 'pending', amount: 250 })).toEqual({ advancePaid: 0, courierCod: 1000 });
  });
  it('invalid order total cannot produce a COD', () => {
    expect(computeCourierCod(null, [])).toBeNull();
    expect(computeCourierCod(-1, [])).toBeNull();
    expect(computeCourierCod('x', [])).toBeNull();
  });
});
