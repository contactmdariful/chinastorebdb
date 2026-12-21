import { QueryClient, QueryObserver } from '@tanstack/react-query';
import { afterEach, describe, expect, it, vi } from 'vitest';
const rpc = vi.hoisted(() => vi.fn(async (_name: string, _args: unknown) => ({ data: { todayOrders: 3 }, error: null })));
vi.mock('@/integrations/supabase/client', () => ({ supabase: { rpc } }));
import { dashboardSummaryQuery } from './dashboardSummaryQuery';

afterEach(() => { vi.useRealTimers(); rpc.mockClear(); });
describe('dashboard summary manual refresh', () => {
  it('loads once for duplicate observers, never auto-polls or refetches on focus/reconnect, and refreshes once manually', async () => {
    vi.useFakeTimers();
    const client = new QueryClient();
    const options = dashboardSummaryQuery();
    const a = new QueryObserver(client, options);
    const b = new QueryObserver(client, options);
    const stopA = a.subscribe(() => {});
    const stopB = b.subscribe(() => {});
    await client.fetchQuery(options);
    expect(rpc).toHaveBeenCalledTimes(1);
    expect(rpc.mock.calls[0]?.[0]).toBe('admin_dashboard_summary');
    expect(options.refetchInterval).toBe(false);
    await vi.advanceTimersByTimeAsync(10 * 60_000);
    client.getQueryCache().onFocus();
    client.getQueryCache().onOnline();
    await vi.advanceTimersByTimeAsync(10);
    expect(rpc).toHaveBeenCalledTimes(1);
    await a.refetch({ cancelRefetch: false });
    expect(rpc).toHaveBeenCalledTimes(2);
    stopA(); stopB(); client.clear();
  });
});