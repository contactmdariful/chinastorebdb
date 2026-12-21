import { describe, it, expect } from 'vitest';
import { orderProfit, courierOutcomes } from './profit';

const items = [{ cost_price: 300, quantity: 2 }];

describe('orderProfit', () => {
  it('delivered = total minus product cost', () => {
    expect(orderProfit({ status: 'delivered', total: 1000, shipping_cost: 60, items })).toBe(400);
  });
  it('returned loses the delivery charge', () => {
    expect(orderProfit({ status: 'returned', total: 1000, shipping_cost: 120, items })).toBe(-120);
  });
  it('shipped is not counted yet', () => {
    expect(orderProfit({ status: 'shipped', total: 1000, shipping_cost: 60, items })).toBe(0);
  });
});

describe('courierOutcomes', () => {
  it('delivery rate uses only finished parcels', () => {
    const r = courierOutcomes([
      { courier: 'Steadfast', status: 'delivered', total: 1000, shipping_cost: 60, items },
      { courier: 'Steadfast', status: 'returned', total: 1000, shipping_cost: 60, items },
      { courier: 'Steadfast', status: 'shipped', total: 1000, shipping_cost: 60, items },
    ]);
    expect(r[0].deliveryRate).toBe(50);
    expect(r[0].profit).toBe(340);
  });
});
