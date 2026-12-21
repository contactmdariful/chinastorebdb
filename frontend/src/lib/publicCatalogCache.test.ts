import { QueryClient, QueryObserver } from '@tanstack/react-query';
import { describe, expect, it, vi } from 'vitest';
import { publicCatalogCache } from './publicCatalogCache';

describe('public catalog cache', () => {
  it('shares ten-minute reads across prefetch/navigation and does not refetch on focus, but revision invalidation still refreshes', async () => {
    vi.useFakeTimers();
    const read = vi.fn(async () => [{ id: 'product-1', price: 1200, stock: 3 }]);
    const client = new QueryClient();
    const opts = { queryKey: ['products'], queryFn: read, ...publicCatalogCache };
    expect(opts.staleTime).toBe(600_000);
    await client.prefetchQuery(opts);
    const observer = new QueryObserver(client, opts);
    let stop = observer.subscribe(() => {});
    await vi.advanceTimersByTimeAsync(599_999);
    await client.fetchQuery(opts);
    expect(read).toHaveBeenCalledTimes(1);
    stop(); stop = observer.subscribe(() => {});
    await vi.advanceTimersByTimeAsync(2);
    client.getQueryCache().onFocus();
    await vi.advanceTimersByTimeAsync(10);
    expect(read).toHaveBeenCalledTimes(1);
    await client.invalidateQueries({ queryKey: ['products'] }, { cancelRefetch: false });
    expect(read).toHaveBeenCalledTimes(2);
    stop(); client.clear(); vi.useRealTimers();
  });
});