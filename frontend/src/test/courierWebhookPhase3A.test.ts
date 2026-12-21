import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { createContext, runInContext } from 'node:vm';
import { createHmac, webcrypto } from 'node:crypto';
import { TextEncoder } from 'node:util';
import ts from 'typescript';
import { describe, expect, it } from 'vitest';

const baseline = readFileSync(resolve('.lovable/staging/webhook-phase3a/baseline-pre-3a-index.ts'), 'utf8');
const staged = readFileSync(resolve('.lovable/staging/webhook-phase3a/index.ts'), 'utf8');
const secret = 'SYNTHETIC_SECRET_SENTINEL';
const pii = 'SYNTHETIC_CUSTOMER_PII_SENTINEL';
const syntheticOrder = { id: '20000000-0000-0000-0000-000000000001', order_number: '144', status: 'shipped' };
type Mode = 'saved' | 'database' | 'transport';
type Scenario = { logMode?: Mode; order?: typeof syntheticOrder | null; lookupError?: boolean; updateError?: boolean; configThrows?: boolean; configMissing?: boolean; notificationThrows?: boolean; lookupThrows?: boolean };
function runtime(source: string, scenario: Scenario = {}) {
  const inserted: Record<string, unknown>[] = [], updates: unknown[] = [], notifications: unknown[] = [], diagnostics: unknown[][] = [];
  const queries: unknown[] = [];
  let handler: (req: Request) => Promise<Response> = async () => { throw new Error('Handler not installed'); };
  const insertClient = { from: () => ({ insert: async (row: Record<string, unknown>) => {
    inserted.push(row);
    if (scenario.logMode === 'transport') throw new Error(pii);
    return { error: scenario.logMode === 'database' ? { code: '23502', message: pii, details: secret } : null };
  } }) };
  const client = { from: (table: string) => {
    queries.push(table);
    if (table === 'webhook_logs') return insertClient.from();
    if (table === 'couriers') {
      const chain = { select: () => chain, eq: () => chain, maybeSingle: async () => {
        if (scenario.configThrows) throw new Error(pii);
        return { data: scenario.configMissing ? null : { api_secret: secret } };
      } };
      return chain;
    }
    if (table === 'orders') {
      const chain = { select: () => chain, or: (query: unknown) => { queries.push(query); return chain; }, maybeSingle: async () => {
        if (scenario.lookupThrows) throw new Error(pii);
        return { data: scenario.lookupError ? null : scenario.order === undefined ? syntheticOrder : scenario.order, error: scenario.lookupError ? { message: pii } : null };
      }, update: (value: unknown) => { updates.push(value); return { eq: async (field: string, id: string) => {
        queries.push([field, id]); return { error: scenario.updateError ? { message: pii } : null };
      } }; } };
      return chain;
    }
    throw new Error('Unexpected synthetic table');
  } };
  const context = createContext({
    createClient: () => client,
    Deno: { env: { get: (key: string) => key === 'SUPABASE_URL' ? 'https://synthetic.invalid' : secret }, serve: (fn: typeof handler) => { handler = fn; } },
    Request, Response, Headers, URL, TextEncoder, Date, crypto: webcrypto,
    console: { log: (...args: unknown[]) => diagnostics.push(args), error: (...args: unknown[]) => diagnostics.push(args), warn: (...args: unknown[]) => diagnostics.push(args) },
    fetch: async (url: string, options: { body: string; headers: unknown }) => {
      // Fully local notification mock; unexpected destinations fail closed, never invoke real fetch.
      if (url !== 'https://synthetic.invalid/functions/v1/order-status-notification') throw new Error('External request forbidden');
      notifications.push({ url, body: JSON.parse(options.body), headers: options.headers });
      if (scenario.notificationThrows) throw new Error(pii);
      return new Response(JSON.stringify({ success: true, phone: pii, token: secret }));
    },
  });
  const input = source.replace(/^import .*createClient.*;\n/m, '');
  const compiled = ts.transpileModule(input, { compilerOptions: { target: ts.ScriptTarget.ES2022, module: ts.ModuleKind.None } }).outputText;
  runInContext(compiled, context);
  return { handler: (req: Request) => handler(req), inserted, updates, notifications, diagnostics, queries,
    log: (ctx: unknown, data: unknown) => (context.createWebhookLog as Function)(insertClient, ctx, data),
    attribution: (candidate: unknown, verified: boolean) => (context.trustedLogContext as Function)(candidate, verified) };
}
function request(provider = 'steadfast', status = 'delivered', options: { invalidSignature?: boolean; body?: Record<string, unknown>; method?: string; raw?: string; authKind?: string } = {}) {
  const body = options.raw ?? JSON.stringify(options.body ?? { courier: provider, source: 'spoofed', consignment_id: 'SYNTHETIC-CN', tracking_id: 'SYNTHETIC-CN', tracking_code: 'SYNTHETIC-TRACK', status, recipient_name: pii, phone: pii, address: pii, note: pii, token: secret, signature: secret, nested: { secret } });
  const headers: Record<string, string> = { 'Content-Type': 'application/json', cookie: secret, apikey: secret, 'x-forwarded-for': pii };
  let url = `https://synthetic.invalid/functions/v1/courier-webhook/${provider}`;
  if (provider === 'steadfast') {
    const token = options.invalidSignature ? 'invalid' : secret;
    if (options.authKind === 'query') url += `?token=${token}`;
    else if (options.authKind === 'header') headers['x-api-key'] = token;
    else headers.authorization = `Bearer ${token}`;
  } else headers[`x-${provider}-signature`] = options.invalidSignature ? 'invalid' : createHmac('sha256', secret).update(body).digest('hex');
  const method = options.method ?? 'POST';
  return new Request(url, { method, headers, ...(method === 'POST' ? { body } : {}) });
}
async function responseShape(response: Response) { return { status: response.status, headers: [...response.headers.entries()], body: await response.text() }; }
function assertPrivateSafe(value: unknown) {
  const text = JSON.stringify(value);
  expect(text).not.toContain(secret); expect(text).not.toContain(pii);
  expect(text).not.toContain('recipient_name'); expect(text).not.toContain('authorization');
}
describe('staged Phase 3A webhook repair', () => {
  it.each(['pathao', 'steadfast', 'redx'])('assigns %s only after actual existing verifier succeeds', async provider => {
    const app = runtime(staged);
    const response = await app.handler(request(provider, provider === 'steadfast' ? 'delivered' : 'Delivered'));
    await response.text();
    expect(response.status).toBe(200);
    expect(app.inserted).toHaveLength(1);
    expect(app.inserted[0]).toMatchObject({ source: provider, courier_code: provider, payload: { authentication_outcome: 'verified' }, processing_result: 'success' });
    assertPrivateSafe(app.inserted); assertPrivateSafe(app.diagnostics);
  });
  it.each(['pathao', 'steadfast', 'redx'])('rejects spoofed %s attribution after failed verifier', async provider => {
    const app = runtime(staged);
    const response = await app.handler(request(provider, 'delivered', { invalidSignature: true }));
    await response.text(); expect(response.status).toBe(401);
    expect(app.inserted[0]).toMatchObject({ source: 'unknown', payload: { authentication_outcome: 'failed' } });
    expect(app.updates).toHaveLength(0); expect(app.notifications).toHaveLength(0);
    assertPrivateSafe(app.inserted); assertPrivateSafe(app.diagnostics);
  });
  it('never trusts an unsupported candidate even if the generic HMAC verifier succeeds', async () => {
    const app = runtime(staged);
    const response = await app.handler(request('unsupported'));
    await response.text(); expect(response.status).toBe(400);
    expect(app.inserted[0]).toMatchObject({ source: 'unknown', payload: { authentication_outcome: 'not_established' } });
    expect(app.attribution('unsupported', true)).toEqual({ source: 'unknown', authenticationOutcome: 'not_established' });
    expect(app.notifications).toHaveLength(0);
  });
  it.each(['bearer', 'header', 'query'])('preserves Steadfast %s secret validation', async authKind => {
    const app = runtime(staged);
    const response = await app.handler(request('steadfast', 'delivered', { authKind }));
    await response.text(); expect(response.status).toBe(200);
    assertPrivateSafe(app.inserted); assertPrivateSafe(app.diagnostics);
  });
  it.each([undefined, null, {}, { source: '' }, { source: 'unsupported', authenticationOutcome: 'verified' }, { source: 'steadfast', authenticationOutcome: 'failed' }, { source: 'unknown', authenticationOutcome: 'verified' }])('rejects missing or invalid logging context before insert (%j)', async ctx => {
    const app = runtime(staged);
    expect(await app.log(ctx, { processing_result: 'error' })).toEqual({ outcome: 'failed', reason: 'invalid_context' });
    expect(app.inserted).toHaveLength(0);
  });
  it.each(['saved', 'database', 'transport'] as const)('reports explicit %s persistence outcome without raw errors', async logMode => {
    const app = runtime(staged, { logMode });
    const result = await app.log({ source: 'unknown', authenticationOutcome: 'not_established' }, { processing_result: 'error', payload: { secret }, request_headers: { token: secret }, error_message: pii, status_received: pii, response_sent: { phone: pii } });
    expect(result).toEqual(logMode === 'saved' ? { outcome: 'saved' } : logMode === 'database' ? { outcome: 'failed', reason: 'database' } : { outcome: 'unconfirmed', reason: 'transport' });
    expect(app.inserted).toHaveLength(1); assertPrivateSafe(app.inserted); assertPrivateSafe(app.diagnostics);
  });
  it('omits unrecognized diagnostic values and incoming source/authentication claims', async () => {
    const app = runtime(staged);
    await app.log({ source: 'steadfast', authenticationOutcome: 'verified' }, { source: pii, authentication_outcome: pii, processing_result: pii, status_received: pii, status_mapped: pii, order_id: pii, order_number: pii, ip_address: pii });
    expect(app.inserted[0]).toMatchObject({ source: 'steadfast', payload: { authentication_outcome: 'verified' }, status_received: null, status_mapped: null, order_id: null, order_number: null, request_headers: null, ip_address: null, processing_result: 'error' });
    assertPrivateSafe(app.inserted);
  });
  const cases: { name: string; scenario: Scenario; req: () => Request }[] = [
    { name: 'success', scenario: {}, req: () => request() },
    { name: 'no change', scenario: { order: { ...syntheticOrder, status: 'delivered' } }, req: () => request() },
    { name: 'unmapped status', scenario: {}, req: () => request('steadfast', pii) },
    { name: 'partial delivery preserved', scenario: {}, req: () => request('steadfast', 'partial_delivered') },
    { name: 'approval pending preserved', scenario: {}, req: () => request('steadfast', 'delivered_approval_pending') },
    { name: 'unknown status mapping preserved', scenario: {}, req: () => request('steadfast', 'unknown_approval_pending') },
    { name: 'returned', scenario: {}, req: () => request('pathao', 'Returned') },
    { name: 'cancelled', scenario: {}, req: () => request('steadfast', 'cancelled') },
    { name: 'unmatched order', scenario: { order: null }, req: () => request() },
    { name: 'lookup error', scenario: { lookupError: true }, req: () => request() },
    { name: 'update error', scenario: { updateError: true }, req: () => request() },
    { name: 'outer config exception', scenario: { configThrows: true }, req: () => request() },
    { name: 'authenticated outer exception', scenario: { lookupThrows: true }, req: () => request() },
    { name: 'missing configured secret', scenario: { configMissing: true }, req: () => request() },
    { name: 'notification exception', scenario: { notificationThrows: true }, req: () => request() },
    { name: 'malformed JSON', scenario: {}, req: () => request('steadfast', '', { raw: pii }) },
    { name: 'unresolved source', scenario: {}, req: () => request('unresolved', '', { body: {} }) },
    { name: 'failed authentication', scenario: {}, req: () => request('steadfast', '', { invalidSignature: true }) },
    { name: 'unsupported source', scenario: {}, req: () => request('unsupported') },
    { name: 'reachability ping', scenario: {}, req: () => request('steadfast', '', { body: { test: true, token: secret } }) },
    { name: 'OPTIONS', scenario: {}, req: () => request('steadfast', '', { method: 'OPTIONS' }) },
    { name: 'GET', scenario: {}, req: () => request('steadfast', '', { method: 'GET' }) },
  ];
  for (const logMode of ['saved', 'database', 'transport'] as const) {
    it.each(cases)(`preserves baseline HTTP/side effects on ${logMode}: $name`, async ({ scenario, req }) => {
      const old = runtime(baseline, scenario), repaired = runtime(staged, { ...scenario, logMode });
      expect(await responseShape(await repaired.handler(req()))).toEqual(await responseShape(await old.handler(req())));
      // Updated timestamp is operational, not a changed business rule.
      const businessUpdates = (updates: unknown[]) => updates.map(value => { const { updated_at, ...rest } = value as Record<string, unknown>; return rest; });
      expect(businessUpdates(repaired.updates)).toEqual(businessUpdates(old.updates));
      expect(repaired.notifications).toEqual(old.notifications);
      expect(repaired.queries).toEqual(old.queries);
      expect(repaired.inserted).toHaveLength(old.inserted.length);
      assertPrivateSafe(repaired.inserted); assertPrivateSafe(repaired.diagnostics);
    });
  }
  it('preserves all provider status mappings and parsing functions exactly', () => {
    const start = '// Map courier-specific status codes';
    const end = '// Determine courier from request';
    expect(staged.slice(staged.indexOf(start), staged.indexOf(end))).toBe(baseline.slice(baseline.indexOf(start), baseline.indexOf(end)));
  });
});
