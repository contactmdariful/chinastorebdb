import { describe, expect, it } from 'vitest';
import { averagePreview, draftTotal, landedPreview } from './purchasing';

describe('purchasing maths (same rules as the server)', () => {
  it('shares extra costs by item value', () => {
    expect(landedPreview([{ qty: 10, unit_cost: 1000 }], 200)).toEqual([1020]);
    // 100 of A (value 1000) and 10 of B (value 3000): freight 400 -> A gets 100, B gets 300.
    expect(landedPreview([{ qty: 100, unit_cost: 10 }, { qty: 10, unit_cost: 300 }], 400)).toEqual([11, 330]);
    expect(landedPreview([{ qty: 5, unit_cost: 0 }, { qty: 5, unit_cost: 0 }], 100)).toEqual([10, 10]);
  });
  it('moves the average by what is still unsold', () => {
    expect(averagePreview(10, 800, 10, 1020)).toBe(910);
    expect(averagePreview(0, 800, 10, 1000)).toBe(1000);
    expect(averagePreview(10, null, 10, 1000)).toBe(1000);
  });
  it('totals an order with its extra cost', () => {
    expect(draftTotal([{ qty: 10, unit_cost: 1000 }, { qty: 2, unit_cost: 250.5 }], 500)).toBe(11001);
  });
});
