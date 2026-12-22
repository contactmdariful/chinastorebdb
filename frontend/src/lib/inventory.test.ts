import { describe, expect, it } from 'vitest';
import { matchesStock, toCsv, totals, type InventoryRow } from './inventory';

const row = (p: Partial<InventoryRow>): InventoryRow => ({
  variant_id: 'v', product_id: 'p', name: 'Rack', sku: null, size: null, color: null, hex: null, cost: 100,
  available: 8, reserved: 2, pending: 1, confirmed: 1, on_hand: 10, in_courier: 0, returning: 0, damaged: 1, ...p,
});

describe('inventory', () => {
  it('judges low and out on sellable units', () => {
    expect(matchesStock(row({ available: 0, on_hand: 2 }), 'out', '')).toBe(true);
    expect(matchesStock(row({ available: 3 }), 'low', 'rac')).toBe(true);
    expect(matchesStock(row({}), 'low', '')).toBe(false);
  });
  it('sums units and counts damaged once per product', () => {
    expect(totals([row({}), row({ variant_id: 'w' })])).toMatchObject({ onHand: 20, reserved: 4, value: 2000, damaged: 1 });
  });
  it('escapes csv formulas', () => {
    expect(toCsv([row({ name: '=1+1' })])).toContain(`"'=1+1"`);
  });
});
