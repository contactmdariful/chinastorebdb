import { beforeEach, describe, expect, it, vi } from 'vitest';

const state = vi.hoisted(() => ({ options: null as unknown, reads: [] as Array<{ method: string; args: unknown[] }>, batches: 0 }));
vi.mock('@tanstack/react-query', () => ({ useQuery: (options: unknown) => { state.options = options; return options; } }));
vi.mock('@/integrations/supabase/client', () => ({ supabase: {
  from: (table: string) => {
    state.reads.push({ method: 'from', args: [table] });
    const builder: Record<string, (...args: unknown[]) => unknown> = {};
    for (const method of ['select', 'in', 'eq', 'not', 'or', 'order', 'limit']) builder[method] = (...args) => {
      state.reads.push({ method, args }); return builder;
    };
    builder.abortSignal = () => { state.batches++; return Promise.resolve({ data: [], error: null }); };
    return builder;
  },
} }));
import { useCourierListEvidence } from '@/hooks/useCourierListEvidence';
type Options = { enabled: boolean; queryKey: unknown[]; staleTime: number; refetchInterval: boolean; refetchOnWindowFocus: boolean; queryFn: (ctx: { signal: AbortSignal }) => Promise<unknown> };
beforeEach(() => { state.reads = []; state.batches = 0; state.options = null; });
describe('bounded private courier list reads', () => {
  it('retains Steadfast pending progress even though the stored observation has no shipped target', async () => {
    useCourierListEvidence('synthetic-user', ['synthetic-order']);
    await (state.options as Options).queryFn({ signal: new AbortController().signal });
    expect(state.reads.find(r => r.method === 'or')?.args).toEqual([
      'target_status.eq.shipped,and(provider.eq.steadfast,raw_status.eq.pending)', { referencedTable: 'progress' },
    ]);
  });
  it('reads 101 orders sequentially in 50-order batches, retaining one embedded row per source', async () => {
    useCourierListEvidence('synthetic-user', Array.from({ length: 101 }, (_, i) => `synthetic-${i}`));
    await (state.options as Options).queryFn({ signal: new AbortController().signal });
    expect(state.batches).toBe(3);
    expect(state.reads.filter(r => r.method === 'in').map(r => (r.args[1] as string[]).length)).toEqual([50, 50, 1]);
    expect(state.reads.filter(r => r.method === 'limit').every(r => r.args[0] === 1)).toBe(true);
  });
  it('uses user-scoped memory keys without auto polling or focus refetch', () => {
    useCourierListEvidence('synthetic-user', ['synthetic-order']);
    const options = state.options as Options;
    expect(options.queryKey.slice(0, 3)).toEqual(['admin-orders', 'synthetic-user', 'courier-list-evidence']);
    expect(options.refetchInterval).toBe(false);
    expect(options.refetchOnWindowFocus).toBe(false);
    expect(options.staleTime).toBe(60_000);
  });
  it('does not run without a signed-in user or orders', () => {
    useCourierListEvidence(undefined, ['synthetic-order']);
    expect((state.options as Options).enabled).toBe(false);
    useCourierListEvidence('synthetic-user', []);
    expect((state.options as Options).enabled).toBe(false);
    expect(state.batches).toBe(0);
  });
});