import { describe, expect, it } from 'vitest';
import { lineTotal, normalizeTiers, unitPrice } from './quantityTiers';

describe('quantity offer', () => {
  const tiers = [{ qty: 3, price: 2699 }, { qty: 2, price: 2799 }, { qty: 1, price: 10 }, { qty: 4, price: 3500 }];
  it('keeps valid tiers, smallest quantity first', () => {
    expect(normalizeTiers(tiers)).toEqual([{ qty: 2, price: 2799 }, { qty: 3, price: 2699 }, { qty: 4, price: 3500 }]);
    expect(normalizeTiers('x')).toEqual([]);
  });
  it('uses the best tier reached, never a higher price (same rule as the server)', () => {
    expect(unitPrice(2999, tiers, 1)).toBe(2999);
    expect(unitPrice(2999, tiers, 2)).toBe(2799);
    expect(unitPrice(2999, tiers, 3)).toBe(2699);
    expect(unitPrice(2999, tiers, 5)).toBe(2699);
    expect(lineTotal({ price: 2999, quantity: 2, tiers })).toBe(5598);
    expect(lineTotal({ price: 250.5, quantity: 2 })).toBe(501);
  });
});
