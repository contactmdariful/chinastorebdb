import { act, renderHook, waitFor } from '@testing-library/react';
import { dehydrate, QueryClient, QueryClientProvider, useQuery } from '@tanstack/react-query';
import type { PropsWithChildren } from 'react';
import { describe, expect, it, vi } from 'vitest';
import { setupQueryPersistence } from './queryPersist';

describe('restored public query refresh', () => {
  it('does not cancel/restart the same pending mount refresh', async () => {
    const stored = new QueryClient();
    stored.setQueryData(['product', 'rack'], { price: 2999, stock: 5 });
    localStorage.setItem('zb_qc_v1', JSON.stringify({ t: Date.now(), state: dehydrate(stored) }));
    const client = new QueryClient({ defaultOptions: { queries: { retry: false } } });
    setupQueryPersistence(client);
    let finish: ((value: { price: number; stock: number }) => void) | undefined;
    const read = vi.fn(() => new Promise<{ price: number; stock: number }>(resolve => { finish = resolve; }));
    const wrapper = ({ children }: PropsWithChildren) => <QueryClientProvider client={client}>{children}</QueryClientProvider>;
    const { result, unmount } = renderHook(() => useQuery({ queryKey: ['product', 'rack'], queryFn: read, staleTime: 0 }), { wrapper });
    await act(async () => { await new Promise(resolve => setTimeout(resolve, 30)); });
    expect(read).toHaveBeenCalledTimes(1);
    expect(result.current.data).toEqual({ price: 2999, stock: 5 });
    await act(async () => { finish?.({ price: 2499, stock: 3 }); });
    await waitFor(() => expect(result.current.data).toEqual({ price: 2499, stock: 3 }));
    unmount(); client.clear(); stored.clear(); localStorage.clear();
  });
});