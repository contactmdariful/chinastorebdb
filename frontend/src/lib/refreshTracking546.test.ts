import { describe, it, expect, vi } from 'vitest';
const invoke = vi.fn();
vi.mock('@/integrations/supabase/client', () => ({ supabase: { functions: { invoke: (...a: unknown[]) => invoke(...a) }, from: vi.fn(), rpc: vi.fn() } }));
import { refreshTracking } from './courierOps';

describe('refreshTracking', () => {
  it('turns an overloaded-server reply (546) into a retry message instead of crashing', async () => {
    invoke.mockResolvedValueOnce({ data: null, error: { message: 'Edge Function returned a non-2xx status code', context: { status: 546 } } });
    await expect(refreshTracking('o1')).rejects.toThrow(/ran out of server capacity/);
  });
  it('asks only for the one order', async () => {
    invoke.mockResolvedValueOnce({ data: { checked: 1, errors: [] }, error: null });
    await refreshTracking('o2');
    expect(invoke).toHaveBeenLastCalledWith('sync-courier-status', { body: { order_ids: ['o2'] } });
  });
});
