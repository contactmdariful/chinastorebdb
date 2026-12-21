import { QueryClient, QueryObserver } from '@tanstack/react-query';
import { afterEach, describe, expect, it, vi } from 'vitest';

const { read } = vi.hoisted(() => ({ read: vi.fn(async () => ({ data: { rev: 2 } })) }));
vi.mock('@/integrations/supabase/client', () => ({ supabase: {
  from: () => ({ select: () => ({ eq: () => ({ maybeSingle: read }) }) }),
} }));
import { announceStorefrontChange, setupStorefrontRevision, STOREFRONT_REVISION_POLL_MS } from './storefrontRevision';

describe('revision refresh concurrency', () => {
  afterEach(() => { vi.useRealTimers(); vi.clearAllMocks(); localStorage.clear(); window.history.replaceState({}, '', '/'); });

  it('joins the pending product read while retaining private data and refreshing stock', async () => {
    vi.useFakeTimers();
    vi.spyOn(document, 'readyState', 'get').mockReturnValue('complete');
    const client = new QueryClient({ defaultOptions: { queries: { retry: false } } });
    client.setQueryData(['product', 'rack'], { stock: 5 });
    const privateRead = vi.fn(async () => []);
    client.setQueryData(['admin-orders'], []);
    const privateObserver = new QueryObserver(client, { queryKey: ['admin-orders'], queryFn: privateRead, staleTime: Infinity });
    const stopPrivate = privateObserver.subscribe(() => {});
    let finish: ((value: { stock: number }) => void) | undefined;
    const productRead = vi.fn(() => new Promise<{ stock: number }>(resolve => { finish = resolve; }));
    const observer = new QueryObserver(client, { queryKey: ['product', 'rack'], queryFn: productRead, staleTime: 0 });
    const stop = observer.subscribe(() => {});
    const dispose = setupStorefrontRevision(client);
    setupStorefrontRevision(client);
    await vi.advanceTimersByTimeAsync(350);
    expect(read).toHaveBeenCalledTimes(1);
    expect(productRead).toHaveBeenCalledTimes(1);
    expect(privateRead).not.toHaveBeenCalled();
    finish?.({ stock: 3 });
    await vi.advanceTimersByTimeAsync(5);
    expect(client.getQueryData(['product', 'rack'])).toEqual({ stock: 3 });
    window.history.replaceState({}, '', '/admin/orders');
    await vi.advanceTimersByTimeAsync(10 * 60_000);
    expect(read).toHaveBeenCalledTimes(1);
    dispose(); stop(); stopPrivate(); client.clear(); vi.restoreAllMocks();
  });

  it('re-checks every 2 minutes and on tab return after 30 s', async () => {
    vi.useFakeTimers();
    vi.spyOn(document, 'readyState', 'get').mockReturnValue('complete');
    vi.spyOn(document, 'visibilityState', 'get').mockReturnValue('visible');
    expect(STOREFRONT_REVISION_POLL_MS).toBe(120_000);
    const client = new QueryClient();
    const dispose = setupStorefrontRevision(client);
    await vi.advanceTimersByTimeAsync(350);
    expect(read).toHaveBeenCalledTimes(1);
    document.dispatchEvent(new Event('visibilitychange'));
    await vi.advanceTimersByTimeAsync(5);
    expect(read).toHaveBeenCalledTimes(1); // just checked
    await vi.advanceTimersByTimeAsync(31_000);
    document.dispatchEvent(new Event('visibilitychange'));
    await vi.advanceTimersByTimeAsync(5);
    expect(read).toHaveBeenCalledTimes(2);
    // Next poll tick that is at least 2 minutes after the last check.
    await vi.advanceTimersByTimeAsync(4 * 60_000);
    expect(read).toHaveBeenCalledTimes(3);
    dispose(); client.clear(); vi.restoreAllMocks();
  });

  it('checks immediately when an admin tab announces a saved change', async () => {
    vi.useFakeTimers();
    vi.spyOn(document, 'readyState', 'get').mockReturnValue('complete');
    const client = new QueryClient();
    const dispose = setupStorefrontRevision(client);
    await vi.advanceTimersByTimeAsync(350);
    expect(read).toHaveBeenCalledTimes(1);
    announceStorefrontChange();
    await vi.advanceTimersByTimeAsync(600);
    vi.useRealTimers();
    await new Promise((r) => setTimeout(r, 50));
    expect(read).toHaveBeenCalledTimes(2);
    dispose(); client.clear(); vi.restoreAllMocks();
  });
});
