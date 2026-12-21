import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { webcrypto } from 'node:crypto';
import { readFileSync } from 'node:fs';
import ts from 'typescript';
import * as helpers from '../../.lovable/staging/meta-compatible/functions/_shared/metaCompatible';
import * as dispatch from '../../.lovable/staging/meta-compatible/functions/_shared/metaOrderDispatch';
import { normalizeCustomer } from '../../.lovable/staging/meta-compatible/functions/_shared/metaCustomer';
import { isPurchaseEligible } from '../../supabase/functions/_shared/purchaseEligibility';

const ROOT = '.lovable/staging/meta-compatible/functions/';
const id = '11111111-1111-4111-8111-111111111111';
const now = Date.now();
const fixture = { name: 'Mary Jane Smith', phone: '০১৭১২৩৪৫৬৭৮', address: 'Synthetic road, Cumilla', shippingZone: 'outside_dhaka' };
const visitor = { external_id: 'synthetic-device', fbp: `fb.1.${now - 2000}.123456789`, fbc: `fb.1.${now - 1000}.test123` };
const source = 'https://chinastorebdb.com/product/synthetic-rack';
const plain = { ...normalizeCustomer(fixture), external_id: visitor.external_id };
const order = { id, customer_name: fixture.name, customer_phone: fixture.phone, customer_address: fixture.address,
  shipping_zone: fixture.shippingZone, device_id: visitor.external_id, customer_id: 'synthetic-customer',
  ...visitor, ip_address: '192.0.2.10', meta_client_user_agent: 'Original synthetic browser',
  meta_checkout_url: source, status: 'confirmed', is_deleted: false, created_at: new Date(now).toISOString(), total: 3499, order_number: 'SYNTHETIC' };
const config = { pixel_id: '1111111111111111', server_capi_enabled: true, purchase_customer_matching: true, test_event_code: 'MUST_NOT_REACH_REAL_EVENTS' };
beforeEach(() => {
  vi.stubGlobal('crypto', webcrypto);
  // JSDOM lacks Deno's AbortSignal.timeout; fake fetches never wait on a network.
  class SyntheticAbortSignal extends AbortSignal {
    static timeout() { return new AbortController().signal; }
  }
  vi.stubGlobal('AbortSignal', SyntheticAbortSignal);
});
afterEach(() => vi.unstubAllGlobals());

function handler(name: string, fetcher: typeof fetch, extras: Record<string, unknown> = {}) {
  const code = readFileSync(ROOT + name + '/index.ts', 'utf8').replace(/^import .*?;\n/gm, '');
  const js = ts.transpileModule(code, { compilerOptions: { target: ts.ScriptTarget.ES2022, module: ts.ModuleKind.None } }).outputText;
  let fn: ((request: Request) => Promise<Response>) | undefined;
  const injected = { ...helpers, ...dispatch, normalizeCustomer, isPurchaseEligible, baseCorsHeaders: { 'Access-Control-Allow-Origin': '*' }, warmCourierRating: async () => {}, ...extras };
  const syntheticEnv: Record<string, string> = { SUPABASE_URL: 'https://synthetic.invalid', SUPABASE_SERVICE_ROLE_KEY: 'synthetic-service-key', SUPABASE_ANON_KEY: 'synthetic-anon-key' };
  const deno = { env: { get: (key: string) => syntheticEnv[key] }, serve: (value: typeof fn) => { fn = value; } };
  new Function('Deno', 'fetch', ...Object.keys(injected), js)(deno, fetcher, ...Object.values(injected));
  if (!fn) throw new Error('Handler did not register');
  return fn;
}
const request = (body: Record<string, unknown>) => new Request('https://synthetic.invalid', { method: 'POST', headers: {
  'Content-Type': 'application/json', 'user-agent': 'Original synthetic browser', 'x-forwarded-for': '192.0.2.10', Authorization: 'Bearer synthetic-fixture-only',
}, body: JSON.stringify({ ...body, test_only: true }) });
const response = (value: unknown, status = 200) => new Response(JSON.stringify(value), { status, headers: { 'Content-Type': 'application/json' } });

describe('isolated current-sender compatibility rules', () => {
  it('uses exact Bangladesh E164 digits including Bangla input', () => {
    expect(helpers.phone(fixture.phone)).toBe('8801712345678');
    expect(helpers.phone('+880 1712 345678')).toBe('8801712345678');
    expect(helpers.phone('017123456789')).toBeUndefined();
  });
  it('derives Cumilla district and Chattogram division', () => expect(plain).toMatchObject({ ct: 'cumilla', st: 'chattogram', country: 'bd' }));
  it('does not invent geography for outside Dhaka or ambiguous addresses', () => {
    expect(normalizeCustomer({ shippingZone: 'outside_dhaka' })).not.toHaveProperty('ct');
    expect(normalizeCustomer({ address: 'Dhaka and Cumilla' })).not.toHaveProperty('ct');
  });
  it('only inside Dhaka supplies Dhaka from the zone alone', () => expect(normalizeCustomer({ shippingZone: 'inside_dhaka' })).toMatchObject({ ct: 'dhaka', st: 'dhaka' }));
  it('splits and normalizes the same customer name as the browser', () => expect(plain).toMatchObject({ fn: 'mary', ln: 'smith' }));
  it('hashes all seven requested contact/identity fields once', async () => {
    const data = await helpers.matchingData({ matching_fields: plain, user_data: visitor }, true);
    for (const k of ['ph', 'fn', 'ln', 'ct', 'st', 'country', 'external_id'] as const) expect(data[k]).toEqual([await helpers.hash(plain[k])]);
    expect(data).toMatchObject({ fbp: visitor.fbp, fbc: visitor.fbc });
  });
  it('never double hashes returning-customer fields', async () => {
    const ph = await helpers.hash('8801712345678');
    expect((await helpers.matchingData({ hashed_matching: { ph } }, true)).ph).toEqual([ph]);
  });
  it('retains permitted event identity but rejects contact matching without supplied permission', async () => expect(await helpers.matchingData({ matching_fields: plain, user_data: visitor }, false)).toEqual({external_id:[await helpers.hash(visitor.external_id)],fbp:visitor.fbp,fbc:visitor.fbc}));
  it('never reads contact fields from custom_data', async () => expect(await helpers.matchingData({ custom_data: { ph: fixture.phone } }, true)).toEqual({}));
  it('retains the click observation timestamp, never dispatch time', () => {
    const out = helpers.originalVisitor({ fb_click_id: 'test123', meta_click_time: new Date(now - 1000).toISOString() }, now + 50000);
    expect(out.fbc).toBe(visitor.fbc);
    expect(helpers.originalVisitor({ fb_click_id: 'test123' }, now)).not.toHaveProperty('fbc');
  });
  it('rejects fbc after 90 days or from the future', () => {
    expect(helpers.browserId(`fb.1.${now - 90 * 86400_000}.test123`, now)).toBeUndefined();
    expect(helpers.browserId(`fb.1.${now + 1}.test123`, now)).toBeUndefined();
  });
  it('keeps original IP/UA without a staff browser fallback', () => {
    expect(helpers.originalVisitor(order)).toMatchObject({ client_ip_address: '192.0.2.10', client_user_agent: 'Original synthetic browser' });
    expect(helpers.originalVisitor({})).not.toHaveProperty('client_user_agent');
  });
  it('keeps the real product path while stripping contact query/fragments', () => {
    expect(helpers.sourceUrl(source + '?phone=private#name')).toBe(source);
    expect(helpers.sourceUrl('https://chinastorebdb.com.evil.invalid/checkout')).toBeUndefined();
    expect(helpers.sourceUrl('https://chinastorebdb.com/admin/orders')).toBeUndefined();
  });
  it('limits optional snapshot writes to the three existing attribution fields', () => {
    expect(helpers.checkoutSnapshot({ meta_context: { event_source_url: source, click_observed_at: now - 1000 }, status: 'shipped', total: 1 }, order.meta_client_user_agent)).toEqual({
      meta_checkout_url: source, meta_client_user_agent: order.meta_client_user_agent, meta_click_time: new Date(now - 1000).toISOString(),
    });
  });
  it('swallows retained tracking failure without throwing into checkout', async () => {
    const tasks: Promise<unknown>[] = [];
    vi.stubGlobal('EdgeRuntime', { waitUntil: (p: Promise<unknown>) => tasks.push(p) });
    helpers.retain(Promise.reject(new Error('Synthetic transport failure')));
    await expect(Promise.all(tasks)).resolves.toEqual([undefined]);
  });
  it('does not dispatch failed, idempotent or context-less saves', () => {
    const fetcher = vi.fn(); vi.stubGlobal('fetch', fetcher);
    for (const result of [{ success: false, orderId: id }, { success: true, idempotent: true, orderId: id }, { success: true, orderId: id }]) dispatch.dispatchOrderPlaced(result, {}, null, 'https://synthetic.invalid', 'anon', 'service');
    expect(fetcher).not.toHaveBeenCalled();
  });
  it('reports server ownership identically for first save and idempotent retry, never without context', () => {
    const raw = { meta_context: { event_source_url: source } };
    expect(dispatch.orderPlacedServerOwned({ success: true, orderId: id }, raw)).toBe(true);
    expect(dispatch.orderPlacedServerOwned({ success: true, idempotent: true, orderId: id }, raw)).toBe(true);
    expect(dispatch.orderPlacedServerOwned({ success: true, orderId: id }, {})).toBe(false);
    expect(dispatch.orderPlacedServerOwned({ success: false, orderId: id }, raw)).toBe(false);
  });
  it('rejects forged internal dispatch signatures', async () => expect(await dispatch.verifiedDispatch({ event_id: 'order_' + id, event_time: Math.floor(now / 1000), order_dispatch_signature: 'forged' }, 'synthetic-key')).toBe(false));

  it('still returns a saved order and schedules SMS when tracking storage fails', async () => {
    const tasks: Promise<unknown>[] = [];
    vi.stubGlobal('EdgeRuntime', { waitUntil: (p: Promise<unknown>) => tasks.push(p) });
    const fetcher = vi.fn(async (url: RequestInfo | URL) => {
      if (String(url).includes('/rpc/place_storefront_order')) return response({ success: true, orderId: id, orderNumber: 'SYNTHETIC', customerId: 'synthetic-customer', subtotal: 3499, shippingCost: 0, total: 3499 });
      throw new Error('Synthetic optional tracking storage unavailable');
    }) as unknown as typeof fetch;
    vi.stubGlobal('fetch', fetcher);
    const sms = vi.fn(async () => undefined);
    const checkout = handler('place-order', fetcher, { dispatchCreatedOrder: sms });
    const result = await checkout(request({ request_id: id, name: fixture.name, phone: '01712345678', address: fixture.address,
      shipping_zone: 'outside_dhaka', items: [{ product_id: id, quantity: 1 }], requires_advance_payment: false,
      advance_payment_amount: 0, risk_score: 0, is_flagged: false, meta_context: { event_source_url: source, matching_fields: plain } }));
    expect(result.status).toBe(200);
    expect(await result.json()).toMatchObject({ success: true, orderId: id, total: 3499, metaServerOrderPlaced: true });
    await expect(Promise.all(tasks)).resolves.toBeDefined();
    expect(sms).toHaveBeenCalledTimes(1);
    // RPC, failed optional snapshot, then the send is still attempted (the page was told to skip its copy).
    expect(fetcher).toHaveBeenCalledTimes(3);
  });

  it('warms the courier rating once, in the background, for a newly saved order', async () => {
    const tasks: Promise<unknown>[] = [];
    vi.stubGlobal('EdgeRuntime', { waitUntil: (p: Promise<unknown>) => tasks.push(p) });
    const fetcher = vi.fn(async () => response({ success: true, idempotent: false, orderId: id, orderNumber: 'SYNTHETIC', total: 3499 })) as unknown as typeof fetch;
    vi.stubGlobal('fetch', fetcher);
    const warm = vi.fn(async () => undefined);
    const checkout = handler('place-order', fetcher, { dispatchCreatedOrder: vi.fn(async () => undefined), warmCourierRating: warm });
    const result = await checkout(request({ request_id: id, name: fixture.name, phone: '01712345678', address: fixture.address,
      shipping_zone: 'outside_dhaka', items: [{ product_id: id, quantity: 1 }], requires_advance_payment: false,
      advance_payment_amount: 0, risk_score: 0, is_flagged: false }));
    expect(result.status).toBe(200);
    await Promise.all(tasks);
    expect(warm).toHaveBeenCalledTimes(1);
    expect((warm.mock.calls[0] as unknown[])[1]).toBe('01712345678');
  });

  it('runs explicit synthetic CFC → save → server OrderPlaced → server-only Purchase with identical matching and IDs', async () => {
    const emitted: Record<string, any>[] = [];
    const calls: string[] = [];
    const fetcher = vi.fn(async (url: RequestInfo | URL, options?: RequestInit) => {
      const target = String(url); calls.push(target);
      if (target.includes('/site_settings?')) return response([{ key: 'meta_tracking_config', value: config }, { key: 'meta_tracking_secrets', value: { capi_access_token: 'synthetic-provider-token' } }]);
      if (target.includes('graph.facebook.com')) { emitted.push(JSON.parse(String(options?.body))); return response({ events_received: 1 }); }
      if (target.includes('/rpc/place_storefront_order')) return response({ success: true, orderId: id, orderNumber: 'SYNTHETIC', customerId: order.customer_id, subtotal: 3499, shippingCost: 0, total: 3499 });
      if (target.includes('/rest/v1/orders')) return options?.method === 'PATCH' ? response(null) : response([order]);
      if (target.includes('/functions/v1/meta-capi')) return capi(request(JSON.parse(String(options?.body))));
      throw new Error('Unexpected synthetic request');
    }) as unknown as typeof fetch;
    vi.stubGlobal('fetch', fetcher);
    const tasks: Promise<unknown>[] = [];
    vi.stubGlobal('EdgeRuntime', { waitUntil: (p: Promise<unknown>) => tasks.push(p) });
    const capi = handler('meta-capi', fetcher);
    const completeId = 'complete_synthetic_checkout';
    const completeResponse = await capi(request({ event_name: 'CheckoutFormComplete', event_id: completeId, event_source_url: source, user_data: visitor, matching_fields: plain }));
    const completeBody = await completeResponse.json();
    expect(completeBody.success, completeBody.reason).toBe(true);
    expect(completeResponse.status).toBe(200);
    const sms = vi.fn(async () => undefined);
    const checkout = handler('place-order', fetcher, { dispatchCreatedOrder: sms });
    const saved = await checkout(request({ request_id: id, name: fixture.name, phone: '01712345678', address: fixture.address,
      shipping_zone: 'outside_dhaka', items: [{ product_id: id, quantity: 1 }], device_id: visitor.external_id,
      requires_advance_payment: false, advance_payment_amount: 0, risk_score: 0, is_flagged: false,
      meta_context: { ...visitor, event_source_url: source, click_observed_at: now - 1000, matching_fields: plain },
    }));
    expect(await saved.json()).toMatchObject({ orderId: id, metaServerOrderPlaced: true });
    await Promise.all(tasks);
    expect(sms).toHaveBeenCalledTimes(1);
    const client = {
      auth: { getUser: async () => ({ data: { user: { id: 'synthetic-fixture-only' } } }) }, rpc: async () => ({ data: true }),
      from: (table: string) => {
        let key = '';
        const values: Record<string, unknown> = { orders: order, customers: {}, order_items: [{ product_id: id, quantity: 1, product_price: 3499 }], fb_purchase_events: null, order_events: { created_at: order.created_at } };
        const query: any = { select: () => query, eq: (k: string, v: string) => { if (k === 'key') key = v; return query; }, order: () => query, limit: () => query,
          maybeSingle: async () => ({ data: table === 'site_settings' ? { value: key === 'meta_tracking_config' ? config : { capi_access_token: 'synthetic-provider-token' } } : values[table] }),
          single: async () => ({ data: values[table] }), insert: async () => ({ data: null }), update: () => query,
          then: (resolve: (v: unknown) => void) => resolve({ data: values[table] }) };
        return query;
      },
    };
    const purchase = handler('fb-purchase-event', fetcher, { createClient: () => client });
    expect((await purchase(request({ order_id: id }))).status).toBe(200);
    // Exactly one server OrderPlaced (from place-order); the page skips its copy on metaServerOrderPlaced.
    expect(emitted.map(b => b.data[0].event_name)).toEqual(['CheckoutFormComplete', 'OrderPlaced', 'Purchase']);
    expect(emitted.map(b => b.data[0].event_id)).toEqual([completeId, 'order_' + id, 'purchase_' + id]);
    for (const body of emitted) {
      expect(body).not.toHaveProperty('test_event_code');
      const event = body.data[0]; expect(event.event_source_url).toBe(source);
      expect(event.user_data).toMatchObject({ fbp: visitor.fbp, fbc: visitor.fbc, client_ip_address: '192.0.2.10', client_user_agent: order.meta_client_user_agent });
      for (const k of ['ph', 'fn', 'ln', 'ct', 'st', 'country', 'external_id'] as const) expect(event.user_data[k]).toEqual([await helpers.hash(plain[k])]);
    }
    expect(calls.filter(c => c.includes('/rpc/place_storefront_order'))).toHaveLength(1);
    expect(calls.filter(c => /sms|courier|status/.test(c))).toEqual([]);
  });
});
describe('released Meta-compatible functions', () => {
  const files = ['fb-purchase-event/index.ts', 'meta-capi/index.ts', 'place-order/index.ts',
    '_shared/metaCompatible.ts', '_shared/metaCustomer.ts', '_shared/metaOrderDispatch.ts'];
  it('ships exactly the reviewed candidates', () => {
    for (const f of files) expect(readFileSync('supabase/functions/' + f, 'utf8')).toBe(readFileSync(ROOT + f, 'utf8'));
  });
  it('logs only fixed error codes, never payloads or success lines', () => {
    for (const f of files) {
      const calls = readFileSync(ROOT + f, 'utf8').match(/console\.\w+\([^)]*\)/g) || [];
      for (const call of calls) expect(call).toMatch(/^console\.error\('[A-Z_]+_E\d{2}'\)$/);
    }
  });
  it('place-order differs from the live logging-only version only by the Meta handoff', () => {
    const live = readFileSync('.lovable/staging/meta-compatible/repository-baseline/place-order/index.ts', 'utf8');
    const strip = (s: string) => s.replace(/^import .*metaOrderDispatch.*\n|^import .*metaCompatible.*\n/gm, '');
    for (const code of ['PLACE_ORDER_E01', 'PLACE_ORDER_E02', 'PLACE_ORDER_E03', 'PLACE_ORDER_E04']) {
      expect(strip(readFileSync(ROOT + 'place-order/index.ts', 'utf8'))).toContain(code);
      expect(live).toContain(code);
    }
  });
});
