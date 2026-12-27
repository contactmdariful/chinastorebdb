import { act, renderHook } from '@testing-library/react';
import { beforeEach, describe, expect, it, vi } from 'vitest';

const rpc = vi.fn();
let perms: string[] = [];
vi.mock('@/integrations/supabase/client', () => ({ supabase: { rpc: (...a: unknown[]) => rpc(...a) } }));
vi.mock('@/contexts/AuthContext', () => ({ useAuth: () => ({ hasPermission: (p: string) => perms.includes(p) }) }));
vi.mock('sonner', () => ({ toast: { error: vi.fn() } }));

import { useCustomerExport } from './dataExport';

describe('customer data downloads', () => {
  beforeEach(() => { rpc.mockReset(); perms = []; });

  it('does nothing without the permission', async () => {
    const run = vi.fn();
    const { result } = renderHook(() => useCustomerExport());
    expect(result.current.allowed).toBe(false);
    await act(async () => { await result.current.guard('customers', 5, run); });
    expect(run).not.toHaveBeenCalled();
    expect(rpc).not.toHaveBeenCalled();
  });

  it('logs first, then downloads', async () => {
    perms = ['data.export'];
    rpc.mockResolvedValue({ error: null });
    const run = vi.fn();
    const { result } = renderHook(() => useCustomerExport());
    await act(async () => { await result.current.guard('customers', 5, run); });
    expect(rpc).toHaveBeenCalledWith('log_data_export', { _kind: 'customers', _rows: 5 });
    expect(run).toHaveBeenCalledTimes(1);
  });

  it('does not download when the log line cannot be written', async () => {
    perms = ['data.export'];
    rpc.mockResolvedValue({ error: { message: 'down' } });
    const run = vi.fn();
    const { result } = renderHook(() => useCustomerExport());
    await act(async () => { await result.current.guard('orders', 2, run); });
    expect(run).not.toHaveBeenCalled();
  });
});
