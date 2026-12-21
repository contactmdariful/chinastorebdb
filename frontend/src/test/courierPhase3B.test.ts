import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { createContext, runInContext } from 'node:vm';
import { webcrypto } from 'node:crypto';
import { TextEncoder } from 'node:util';
import ts from 'typescript';
import { describe, expect, it } from 'vitest';
import {
  classifyCourierStatus, runCourierPoll, type ApplyInput, type ApplyResult, type LookupResult, type PollDeps, type PollOrder,
} from '../../.lovable/staging/courier-phase3b/functions/_shared/courierStatus';

const STAGE = '.lovable/staging/courier-phase3b/functions';
const shared = readFileSync(resolve(STAGE, '_shared/courierStatus.ts'), 'utf8');
const webhook = readFileSync(resolve(STAGE, 'courier-webhook/index.ts'), 'utf8');
const secret = 'SYNTHETIC_SECRET_SENTINEL';
const pii = 'SYNTHETIC_CUSTOMER_PII_SENTINEL';

describe('Phase 3B shared courier classifier', () => {
  it('only final full delivery targets Delivered', () => {
    expect(classifyCourierStatus('steadfast', 'delivered')).toMatchObject({ outcome: 'final_delivered', target: 'delivered' });
    expect(classifyCourierStatus('pathao', 'Delivered')).toMatchObject({ outcome: 'final_delivered', target: 'delivered' });
    expect(classifyCourierStatus('redx', 'Delivered')).toMatchObject({ outcome: 'final_delivered', target: 'delivered' });
  });
  it.each(['delivered_approval_pending', 'cancelled_approval_pending'])('approval-pending %s never changes status', s => {
    expect(classifyCourierStatus('steadfast', s)).toMatchObject({ outcome: 'provisional', target: null });
  });
  it.each([['steadfast', 'partial_delivered'], ['pathao', 'Partial Delivery']] as const)('%s %s targets Partial Delivered, never Delivered', (p, s) => {
    expect(classifyCourierStatus(p, s)).toMatchObject({ outcome: 'partial', target: 'partial_delivered' });
  });
  it('partial delivery still awaiting approval changes nothing', () => {
    expect(classifyCourierStatus('steadfast', 'partial_delivered_approval_pending')).toMatchObject({ outcome: 'provisional', target: null });
  });
  it.each([['steadfast', 'unknown'], ['steadfast', 'unknown_approval_pending'], ['steadfast', 'Something New'], ['pathao', ''], ['redx', 42]] as const)('unknown %s %s has no target', (p, s) => {
    expect(classifyCourierStatus(p, s)).toMatchObject({ outcome: 'unknown', target: null });
  });
  it('return in progress is provisional, not Returned', () => {
    expect(classifyCourierStatus('pathao', 'Return In Transit').target).toBeNull();
    expect(classifyCourierStatus('redx', 'Return').target).toBeNull();
    expect(classifyCourierStatus('pathao', 'Returned to Merchant')).toMatchObject({ outcome: 'returned', target: 'returned' });
  });
  it('never targets Confirmed or Pending and keeps the raw status', () => {
    const c = classifyCourierStatus('steadfast', ' In_Transit ');
    expect(c).toMatchObject({ rawStatus: 'In_Transit', knownStatus: 'in_transit', outcome: 'intermediate', target: 'shipped' });
    expect(classifyCourierStatus('steadfast', 'pending').target).toBeNull();
  });
});

function order(i: number, status = 'shipped'): PollOrder {
  return { id: `00000000-0000-4000-a000-${String(i).padStart(12, '0')}`, order_number: String(100 + i), status, courier_id: 'c1', consignment_id: `CN${i}`, tracking_code: null, status_version: '1:t', lease_token: `lease-${i}` };
}
function pollHarness(orders: PollOrder[], lookup: (o: PollOrder, call: number, signal: AbortSignal) => Promise<LookupResult>, apply?: (i: ApplyInput) => ApplyResult) {
  const calls = { lookups: new Map<string, number>(), applied: [] as ApplyInput[], released: [] as string[], notified: [] as string[], sleeps: [] as number[] };
  let queue = [...orders];
  const deps: PollDeps = {
    claim: async (n) => { const b = queue.slice(0, n); queue = queue.slice(n); return b; },
    courierFor: () => ({ code: 'steadfast', active: true }),
    lookup: (_code, o, signal) => { const n = (calls.lookups.get(o.id) ?? 0) + 1; calls.lookups.set(o.id, n); return lookup(o, n, signal); },
    apply: async (i) => { calls.applied.push(i); return apply ? apply(i) : { result: i.target ? 'applied' : 'ignored', status: i.target ?? i.expected_status }; },
    release: async (o) => { calls.released.push(o.id); },
    notify: async (id) => { calls.notified.push(id); },
    sleep: async (ms) => { calls.sleeps.push(ms); },
  };
  return { deps, calls };
}

describe('Phase 3B polling worker', () => {
  it('isolates one failed lookup and continues with other orders', async () => {
    const h = pollHarness([order(1), order(2), order(3)], async (o) => o.id.endsWith('2') ? { kind: 'http', status: 500 } : { kind: 'ok', raw: 'delivered' });
    const s = await runCourierPoll(h.deps, { timeoutMs: 50 });
    expect(s.updated).toBe(2); expect(s.errors).toEqual([{ order_id: order(2).id, order_number: '102', error: 'lookup_http_500' }]);
    expect(h.calls.released).toEqual([order(2).id]);
  });
  it('timeouts and network errors are not retried immediately', async () => {
    const h = pollHarness([order(1), order(2)], (o, _n, signal) => o.id.endsWith('1')
      ? new Promise((_, reject) => signal.addEventListener('abort', () => reject(new Error('aborted'))))
      : Promise.reject(new Error('reset')));
    const s = await runCourierPoll(h.deps, { timeoutMs: 20 });
    expect(s.errors.map(e => e.error)).toEqual(['lookup_timeout', 'lookup_network']);
    expect([...h.calls.lookups.values()]).toEqual([1, 1]);
    expect(h.calls.applied).toHaveLength(0); expect(h.calls.notified).toHaveLength(0);
  });
  it('retries an explicit transient answer at most once', async () => {
    const h = pollHarness([order(1), order(2)], async (o, n) => o.id.endsWith('1') ? (n === 1 ? { kind: 'http', status: 503 } : { kind: 'ok', raw: 'delivered' }) : { kind: 'http', status: 503 });
    const s = await runCourierPoll(h.deps, { timeoutMs: 50, retryDelayMs: 7 });
    expect([...h.calls.lookups.values()]).toEqual([2, 2]); expect(s.updated).toBe(1); expect(s.errors[0].error).toBe('lookup_http_503');
  });
  it('sends the captured snapshot and lease to the database and notifies only applied results', async () => {
    const h = pollHarness([order(1), order(2), order(3)], async (o) => ({ kind: 'ok', raw: o.id.endsWith('1') ? 'delivered' : 'delivered_approval_pending' }),
      (i) => i.order_id.endsWith('3') ? { result: 'stale', reason: 'state_changed' } : { result: i.target ? 'applied' : 'ignored', status: i.target ?? 'shipped' });
    const s = await runCourierPoll(h.deps);
    expect(h.calls.applied[0]).toMatchObject({ source: 'polling', expected_status: 'shipped', expected_version: '1:t', lease_token: 'lease-1', target: 'delivered' });
    expect(h.calls.applied[1]).toMatchObject({ outcome: 'provisional', target: null });
    expect(s).toMatchObject({ updated: 1, ignored: 1, stale: 1 }); expect(h.calls.notified).toEqual([order(1).id]);
  });
  it('claims in bounded batches and stops at the 500-order limit', async () => {
    const many = Array.from({ length: 520 }, (_, i) => order(i));
    const sizes: number[] = [];
    const h = pollHarness(many, async () => ({ kind: 'ok', raw: 'in_transit' }));
    const claim = h.deps.claim; h.deps.claim = async (n) => { sizes.push(n); return claim(n); };
    const s = await runCourierPoll(h.deps);
    expect(s.checked).toBe(500); expect(Math.max(...sizes)).toBe(25); expect(sizes.length).toBe(20);
  });
  it('polling never sends a delivery notification for Partial Delivered', async () => {
    const h = pollHarness([order(1)], async () => ({ kind: 'ok', raw: 'partial_delivered' }), (i) => ({ result: 'applied', status: i.target ?? 'shipped' }));
    const s = await runCourierPoll(h.deps);
    expect(s.updated).toBe(1); expect(h.calls.applied[0].target).toBe('partial_delivered'); expect(h.calls.notified).toEqual([]);
  });
  it('failed database decision keeps the order for the next run and never notifies', async () => {
    const h = pollHarness([order(1)], async () => ({ kind: 'ok', raw: 'delivered' }), () => ({ result: 'failed', reason: 'database' }));
    const s = await runCourierPoll(h.deps);
    expect(s.errors[0].error).toBe('apply_database'); expect(h.calls.released).toEqual([order(1).id]); expect(h.calls.notified).toEqual([]);
  });
});

// Staged webhook executed with the real shared module and synthetic clients only.
function webhookRuntime(decide: (i: Record<string, unknown>, n: number) => Record<string, unknown>) {
  const inserted: Record<string, unknown>[] = [], applies: Record<string, unknown>[] = [], notifications: unknown[] = [], diagnostics: unknown[][] = [], direct: unknown[] = [];
  let handler: (r: Request) => Promise<Response> = async () => { throw new Error('missing'); };
  const client = {
    rpc: async (name: string, args: Record<string, unknown>) => {
      if (name === 'courier_status_snapshot') return { data: { status: 'shipped', status_version: '1:t' }, error: null };
      applies.push(args); return { data: decide(args, applies.length), error: null };
    },
    from: (table: string) => {
      if (table === 'webhook_logs') return { insert: async (row: Record<string, unknown>) => { inserted.push(row); return { error: null }; } };
      const chain: Record<string, unknown> = {
        select: () => chain, eq: () => chain, or: () => chain,
        update: (v: unknown) => { direct.push(v); return { eq: async () => ({ error: null }) }; },
        maybeSingle: async () => table === 'couriers' ? { data: { api_secret: secret } } : { data: { id: '20000000-0000-0000-0000-000000000001', status: 'shipped', order_number: '144' }, error: null },
      };
      return chain;
    },
  };
  const context = createContext({
    createClient: () => client, Request, Response, Headers, URL, TextEncoder, Date, crypto: webcrypto, AbortController, setTimeout, clearTimeout,
    Deno: { env: { get: (k: string) => k === 'SUPABASE_URL' ? 'https://synthetic.invalid' : secret }, serve: (fn: typeof handler) => { handler = fn; } },
    console: { log: (...a: unknown[]) => diagnostics.push(a), error: (...a: unknown[]) => diagnostics.push(a), warn: (...a: unknown[]) => diagnostics.push(a) },
    fetch: async (url: string, o: { body: string }) => {
      if (url !== 'https://synthetic.invalid/functions/v1/order-status-notification') throw new Error('External request forbidden');
      notifications.push(JSON.parse(o.body)); return new Response('{}');
    },
  });
  const strip = (src: string) => src.replace(/^import[\s\S]*?;\n/gm, '').replace(/^export /gm, '');
  runInContext(ts.transpileModule(strip(shared) + '\n' + strip(webhook), { compilerOptions: { target: ts.ScriptTarget.ES2022, module: ts.ModuleKind.None } }).outputText, context);
  const send = (status: string) => handler(new Request('https://synthetic.invalid/functions/v1/courier-webhook/steadfast', {
    method: 'POST', headers: { authorization: `Bearer ${secret}`, 'content-type': 'application/json', 'x-forwarded-for': pii },
    body: JSON.stringify({ consignment_id: 'CN1', tracking_code: 'TR1', status, recipient_name: pii, phone: pii, token: secret }),
  }));
  return { send, inserted, applies, notifications, diagnostics, direct };
}

describe('Phase 3B staged webhook', () => {
  it('applies final delivery through the shared RPC without writing payment directly', async () => {
    const w = webhookRuntime(() => ({ result: 'applied', status: 'delivered', previous_status: 'shipped' }));
    const r = await w.send('delivered'); const body = await r.json();
    expect(r.status).toBe(200); expect(body).toMatchObject({ success: true, new_status: 'delivered', status_result: 'applied' });
    expect(w.applies[0]).toMatchObject({ _source: 'webhook', _outcome: 'final_delivered', _target: 'delivered', _expected_status: 'shipped', _expected_version: '1:t', _lease_token: null });
    expect(w.direct).toEqual([]); expect(w.notifications).toEqual([{ order_id: '20000000-0000-0000-0000-000000000001', new_status: 'delivered', tracking_code: 'TR1' }]);
  });
  it('partial delivery is applied as Partial Delivered without a delivery SMS', async () => {
    const w = webhookRuntime(() => ({ result: 'applied', status: 'partial_delivered' }));
    const body = await (await w.send('partial_delivered')).json();
    expect(w.applies[0]).toMatchObject({ _outcome: 'partial', _target: 'partial_delivered' });
    expect(body.new_status).toBe('partial_delivered'); expect(w.notifications).toEqual([]); expect(w.direct).toEqual([]);
  });
  it.each(['delivered_approval_pending', 'partial_delivered_approval_pending', 'unknown', 'brand_new_status'])('%s is sent without a target and causes no notification', async (status) => {
    const w = webhookRuntime((i) => ({ result: 'ignored', status: 'shipped', reason: `not_final_${i._outcome}` }));
    const body = await (await w.send(status)).json();
    expect(w.applies[0]._target).toBeNull(); expect(body.new_status).toBe('shipped'); expect(w.notifications).toEqual([]); expect(w.direct).toEqual([]);
  });
  it('duplicate deliveries do not repeat notifications', async () => {
    const w = webhookRuntime(() => ({ result: 'duplicate', status: 'delivered' }));
    const body = await (await w.send('delivered')).json();
    expect(body.status_result).toBe('duplicate'); expect(w.notifications).toEqual([]);
    expect(w.inserted[0]).toMatchObject({ processing_result: 'no_change' });
  });
  it('re-reads once after a concurrent change and then accepts the database decision', async () => {
    const w = webhookRuntime((_i, n) => n === 1 ? { result: 'stale', reason: 'state_changed' } : { result: 'ignored', reason: 'terminal_state', status: 'cancelled' });
    const body = await (await w.send('delivered')).json();
    expect(w.applies).toHaveLength(2); expect(body.new_status).toBe('cancelled'); expect(w.notifications).toEqual([]);
  });
  it('database failure returns the existing 500 shape without notifying', async () => {
    const w = webhookRuntime(() => ({ result: 'failed', reason: 'database' }));
    const r = await w.send('delivered');
    expect(r.status).toBe(500); expect((await r.json()).error).toBe('Failed to update order'); expect(w.notifications).toEqual([]);
  });
  it('keeps Phase 3A attribution and redaction', async () => {
    const w = webhookRuntime(() => ({ result: 'applied', status: 'delivered' }));
    await (await w.send('delivered')).text();
    expect(w.inserted[0]).toMatchObject({ source: 'steadfast', courier_code: 'steadfast', payload: { authentication_outcome: 'verified' }, status_received: 'delivered', request_headers: null, ip_address: null });
    const text = JSON.stringify([w.inserted, w.diagnostics]);
    expect(text).not.toContain(secret); expect(text).not.toContain(pii);
  });
  it('unknown provider statuses are not persisted in diagnostics', async () => {
    const w = webhookRuntime(() => ({ result: 'ignored', status: 'shipped' }));
    await (await w.send(pii)).text();
    expect(w.inserted[0].status_received).toBeNull(); expect(JSON.stringify(w.inserted)).not.toContain(pii);
  });
});