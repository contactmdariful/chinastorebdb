import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { createContext, runInContext } from 'node:vm';
import ts from 'typescript';
import { describe, expect, it } from 'vitest';
import { runCourierPoll, type PollDeps, type PollOrder } from '../../supabase/functions/_shared/courierStatus';

const order = (i: number): PollOrder => ({
  id: `00000000-0000-4000-a000-${String(i).padStart(12, '0')}`, order_number: String(i), status: 'shipped',
  courier_id: 'c1', consignment_id: `CN${i}`, tracking_code: null, status_version: '1:t', lease_token: `l${i}`,
});

// Models the real database: the lease is freed after every decision and unchanged orders keep their
// updated_at, so "claim the oldest N" hands back the same orders on every call.
function realisticDeps(all: PollOrder[], clock = { t: 0 }, stepMs = 0) {
  const lookups = new Map<string, number>(); const released: string[] = [];
  const deps: PollDeps = {
    claim: async (n) => all.slice(0, n),
    courierFor: () => ({ code: 'steadfast', active: true }),
    lookup: async (_c, o) => { lookups.set(o.id, (lookups.get(o.id) ?? 0) + 1); clock.t += stepMs; return { kind: 'ok', raw: 'in_transit' }; },
    apply: async () => ({ result: 'duplicate' }),
    release: async (o) => { released.push(o.id); },
    notify: async () => {},
    sleep: async () => {},
    now: () => clock.t,
  };
  return { deps, lookups, released };
}

describe('courier polling loop guard', () => {
  it('checks each order at most once per run even when the database re-offers it', async () => {
    const h = realisticDeps([order(1), order(2), order(3)]);
    const s = await runCourierPoll(h.deps);
    expect(s.checked).toBe(3);
    expect([...h.lookups.values()]).toEqual([1, 1, 1]);
    expect(h.released).toHaveLength(3); // the re-offered leases are handed back, not left held
  });

  it('stops before the platform wall-clock limit and releases unchecked orders', async () => {
    const clock = { t: 0 };
    const many = Array.from({ length: 25 }, (_, i) => order(i));
    const h = realisticDeps(many, clock, 10_000);
    const s = await runCourierPoll(h.deps, { budgetMs: 30_000 });
    expect(s.stopped).toBe('time_budget');
    expect(s.checked).toBe(3);
    expect(h.released.length).toBe(22);
  });
});

// Runs the real sync-courier-status entrypoint with synthetic clients only (no network).

function entrypointRuntime(shippedIds: string[]) {
  const claims: Array<string[] | null> = [];
  const lookups: string[] = [];
  const leased = new Set<string>();
  const client = {
    from: (table: string) => {
      if (table === 'couriers') return { select: async () => ({ data: [{ id: 'c1', code: 'steadfast', api_key: 'k', api_secret: 's', is_active: true }], error: null }) };
      const chain: Record<string, unknown> = {};
      for (const m of ['select', 'in', 'not', 'order']) chain[m] = () => chain;
      chain.limit = async () => ({ data: shippedIds.map((id) => ({ id })), error: null });
      return chain;
    },
    rpc: async (name: string, args: Record<string, unknown>) => {
      if (name === 'claim_courier_sync_orders') {
        const ids = args._order_ids as string[] | null; claims.push(ids);
        // Same rule as the database: any shipped order without a live lease, oldest first.
        const pool = (ids ?? shippedIds).filter((id) => shippedIds.includes(id) && !leased.has(id)).slice(0, args._limit as number);
        pool.forEach((id) => leased.add(id));
        return { data: pool.map((id) => ({ id, order_number: id, status: 'shipped', courier_id: 'c1', consignment_id: `CN-${id}`, tracking_code: null, status_version: '1:t', lease_token: 't' })), error: null };
      }
      if (name === 'apply_courier_status' || name === 'release_courier_sync_lease') { leased.delete(args._order_id as string); return { data: { result: 'duplicate' }, error: null }; }
      throw new Error(`unexpected rpc ${name}`);
    },
    functions: { invoke: async () => ({}) },
  };
  let handler: (r: Request) => Promise<Response> = async () => { throw new Error('missing'); };
  const context = createContext({
    createClient: () => client, Request, Response, Headers, URL, JSON, Math, Map, Set, Date, Promise, AbortController,
    setTimeout: (fn: () => void) => { fn(); return 0; }, clearTimeout: () => {},
    serve: (fn: typeof handler) => { handler = fn; },
    Deno: { env: { get: () => 'synthetic' } }, console: { log() {}, error() {}, warn() {} },
    fetch: async (url: string) => { lookups.push(url); return new Response(JSON.stringify({ delivery_status: 'in_transit' })); },
  });
  const strip = (src: string) => src.replace(/^import[\s\S]*?;\n/gm, '').replace(/^export /gm, '');
  const shared = readFileSync(resolve('supabase/functions/_shared/courierStatus.ts'), 'utf8');
  const entry = readFileSync(resolve('supabase/functions/sync-courier-status/index.ts'), 'utf8');
  runInContext(ts.transpileModule(strip(shared) + '\n' + strip(entry), { compilerOptions: { target: ts.ScriptTarget.ES2022, module: ts.ModuleKind.None } }).outputText, context);
  const call = (body: unknown) => handler(new Request('https://synthetic.invalid/functions/v1/sync-courier-status', { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify(body) }));
  return { call, claims, lookups };
}

describe('sync-courier-status entrypoint', () => {
  it('scheduled run checks every shipped parcel exactly once, beyond the first claim batch', async () => {
    const ids = Array.from({ length: 60 }, (_, i) => `00000000-0000-4000-a000-${String(i).padStart(12, '0')}`);
    const rt = entrypointRuntime(ids);
    const res = await rt.call({});
    const summary = await res.json();
    expect(res.status).toBe(200);
    expect(summary.checked).toBe(60);
    expect(new Set(rt.lookups).size).toBe(60);
    expect(rt.lookups).toHaveLength(60);
    expect(rt.claims.every((c) => Array.isArray(c) && c.length <= 25)).toBe(true);
  });
  it('admin-selected orders are still limited to the requested IDs', async () => {
    const ids = ['00000000-0000-4000-a000-000000000001', '00000000-0000-4000-a000-000000000002'];
    const rt = entrypointRuntime(ids);
    const summary = await (await rt.call({ order_ids: [ids[1]] })).json();
    expect(summary.checked).toBe(1);
    expect(rt.claims).toEqual([[ids[1]]]);
  });
});

describe('courier polling runs lookups in parallel', () => {
  it('looks up 4 parcels at once, checks each once, and still releases or applies every lease', async () => {
    const all = Array.from({ length: 10 }, (_, i) => order(i + 1));
    let active = 0; let peak = 0; const applied: string[] = [];
    const deps: PollDeps = {
      claim: async (n) => all.slice(0, n),
      courierFor: () => ({ code: 'steadfast', active: true }),
      lookup: async () => { active++; peak = Math.max(peak, active); await new Promise((r) => setTimeout(r, 5)); active--; return { kind: 'ok', raw: 'in_transit' }; },
      apply: async (i) => { applied.push(i.order_id); return { result: 'duplicate' }; },
      release: async () => {},
      notify: async () => {},
      sleep: async () => {},
    };
    const s = await runCourierPoll(deps);
    expect(s.checked).toBe(10);
    expect(peak).toBe(4);
    expect(new Set(applied).size).toBe(10);
    expect(applied).toHaveLength(10);
  });

  it('concurrency 1 keeps the old one-at-a-time behaviour', async () => {
    const all = Array.from({ length: 3 }, (_, i) => order(i + 1));
    let active = 0; let peak = 0;
    const deps: PollDeps = {
      claim: async (n) => all.slice(0, n), courierFor: () => ({ code: 'steadfast', active: true }),
      lookup: async () => { active++; peak = Math.max(peak, active); await new Promise((r) => setTimeout(r, 2)); active--; return { kind: 'ok', raw: 'x' }; },
      apply: async () => ({ result: 'duplicate' }), release: async () => {}, notify: async () => {}, sleep: async () => {},
    };
    await runCourierPoll(deps, { concurrency: 1 });
    expect(peak).toBe(1);
  });
});
