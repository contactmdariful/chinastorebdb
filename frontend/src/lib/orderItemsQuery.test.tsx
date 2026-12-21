import { act, renderHook, waitFor } from '@testing-library/react';
import { QueryClient, QueryClientProvider, useQuery } from '@tanstack/react-query';
import type { PropsWithChildren } from 'react';
import { describe, expect, it } from 'vitest';
import { orderItemsQueryKey } from './orderItemsQuery';

describe('incomplete order quantity refresh', () => {
  it('shows 3 → 2 → 1 even when item refetch completes before updated order props', async () => {
    const client = new QueryClient({ defaultOptions: { queries: { retry: false } } });
    const wrapper = ({ children }: PropsWithChildren) => (
      <QueryClientProvider client={client}>{children}</QueryClientProvider>
    );
    const orderWithQuantity = (quantity: number) => ({
      id: 'incomplete-order', status: 'abandoned',
      notes: JSON.stringify({ cart_data: [{ quantity, price: 100 }] }),
    });
    const { result, rerender, unmount } = renderHook(({ order }) => useQuery({
      queryKey: orderItemsQueryKey(order),
      queryFn: async () => JSON.parse(order.notes).cart_data as { quantity: number; price: number }[],
    }), { wrapper, initialProps: { order: orderWithQuantity(3) } });

    await waitFor(() => expect(result.current.data?.[0].quantity).toBe(3));
    for (const quantity of [2, 1]) {
      // Reproduce the race: invalidation still sees the previous order prop.
      await act(async () => {
        await client.invalidateQueries({ queryKey: ['order-items', 'incomplete-order'] });
      });
      rerender({ order: orderWithQuantity(quantity) });
      await waitFor(() => expect(result.current.data?.[0].quantity).toBe(quantity));
    }
    expect(result.current.data?.[0].quantity).toBe(1);
    unmount();
    client.clear();
  });

  it('replaces abandoned fallback items when the order becomes confirmed', () => {
    const abandoned = orderItemsQueryKey({ id: 'o', status: 'abandoned', notes: '{"cart_data":[]}' });
    const confirmed = orderItemsQueryKey({ id: 'o', status: 'confirmed', notes: null });
    expect(confirmed).not.toEqual(abandoned);
    expect(confirmed.slice(0, 2)).toEqual(['order-items', 'o']);
  });
});