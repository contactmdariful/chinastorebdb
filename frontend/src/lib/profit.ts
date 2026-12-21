/** Shared per-order profit rules used by reports. */
export interface ProfitOrder {
  status: string;
  total: number | null;
  shipping_cost: number | null;
  items: { cost_price: number | null; quantity: number }[];
}

export const goodsCost = (o: ProfitOrder) =>
  o.items.reduce((s, i) => s + (Number(i.cost_price) || 0) * (i.quantity || 0), 0);

/**
 * Delivered: money collected minus product cost.
 * Returned: goods come back, but the delivery charge is lost.
 * Anything else: not counted yet (0).
 */
export const orderProfit = (o: ProfitOrder): number => {
  if (o.status === 'delivered') return (Number(o.total) || 0) - goodsCost(o);
  if (o.status === 'returned') return -(Number(o.shipping_cost) || 0);
  return 0;
};

export interface CourierOutcome {
  courier: string;
  sent: number;
  delivered: number;
  returned: number;
  inTransit: number;
  deliveryRate: number;
  profit: number;
}

export const courierOutcomes = (orders: (ProfitOrder & { courier: string })[]): CourierOutcome[] => {
  const map = new Map<string, CourierOutcome>();
  for (const o of orders) {
    const r = map.get(o.courier) ?? { courier: o.courier, sent: 0, delivered: 0, returned: 0, inTransit: 0, deliveryRate: 0, profit: 0 };
    r.sent++;
    if (o.status === 'delivered') r.delivered++;
    else if (o.status === 'returned') r.returned++;
    else r.inTransit++;
    r.profit += orderProfit(o);
    map.set(o.courier, r);
  }
  return [...map.values()].map((r) => {
    const finished = r.delivered + r.returned;
    return { ...r, deliveryRate: finished ? Math.round((r.delivered / finished) * 100) : 0 };
  });
};
