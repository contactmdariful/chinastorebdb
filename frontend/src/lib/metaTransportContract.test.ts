import { describe, expect, it, vi } from 'vitest';
import { capiRoute, classifyMetaResponse, sendMeta, META_GATEWAY_BASE } from '../../.lovable/staging/meta-phase2/functions/_shared/metaTransport';

const config = { lovableApiKey: 'fake-test', connectionKey: 'fake-connection', graphVersion: 'v25.0', datasetId: '1234567890', testMode: true, testEventCode: 'LOCAL_TEST' };
const scope = { test: true, source: 'preview', synthetic: true, realOrder: false } as const;
const ok = (body: unknown, status = 200, headers: Record<string, string> = {}) => vi.fn(async () => new Response(JSON.stringify(body), { status, headers }));

describe('Meta CAPI transport contract (fake network only)', () => {
  it('posts to the connector gateway events edge with gateway headers and the test code', async () => {
    const f = ok({ events_received: 1, fbtrace_id: 'x' });
    const r = await sendMeta({ event_id: 'purchase_1' }, config, f as unknown as typeof fetch, scope);
    expect(r.success).toBe(true);
    const [url, init] = f.mock.calls[0] as unknown as [string, RequestInit];
    expect(url).toBe(`${META_GATEWAY_BASE}/v25.0/1234567890/events`);
    const headers = init.headers as Record<string, string>;
    expect(headers.Authorization).toBe('Bearer fake-test');
    expect(headers['X-Connection-Api-Key']).toBe('fake-connection');
    expect(JSON.parse(String(init.body)).test_event_code).toBe('LOCAL_TEST');
    expect(String(init.body)).not.toContain('access_token');
  });
  it('live mode never sends a test code', async () => {
    const f = ok({ events_received: 1 });
    await sendMeta({}, { ...config, testMode: false, testEventCode: 'LOCAL_TEST' }, f as unknown as typeof fetch);
    expect(JSON.parse(String((f.mock.calls[0] as unknown as [string, RequestInit])[1].body)).test_event_code).toBeUndefined();
  });
  it('global test mode without an explicit request scope makes no network call', async () => {
    const f = vi.fn();
    expect((await sendMeta({}, config, f)).response).toEqual({ test_scope_rejected: true });
    expect(f).not.toHaveBeenCalled();
  });
  it('a real order cannot be routed to Test Events even when marked test', async () => {
    const f = vi.fn();
    const invalid = { ...scope, realOrder: true } as unknown as typeof scope;
    expect((await sendMeta({}, config, f, invalid)).success).toBe(false);
    expect(f).not.toHaveBeenCalled();
  });
  it('explicit synthetic test permission allows the test code', async () => {
    const f = ok({ events_received: 1 });
    await sendMeta({}, config, f as unknown as typeof fetch, { ...scope, source: 'explicit-test' });
    expect(JSON.parse(String((f.mock.calls[0] as unknown as [string, RequestInit])[1].body)).test_event_code).toBe('LOCAL_TEST');
  });
  it('a marked test request cannot fall through to live delivery', async () => {
    const f = vi.fn();
    expect((await sendMeta({}, { ...config, testMode: false }, f, scope)).success).toBe(false);
    expect(f).not.toHaveBeenCalled();
  });
  it('non-synthetic visitor data cannot use a test code', async () => {
    const f = vi.fn();
    const invalid = { ...scope, synthetic: false } as unknown as typeof scope;
    expect((await sendMeta({}, config, f, invalid)).success).toBe(false);
    expect(f).not.toHaveBeenCalled();
  });
  it('rejects malformed version or dataset before any request', async () => {
    expect(capiRoute('25', '1234567890')).toBeNull();
    expect(capiRoute('v25.0', '../me')).toBeNull();
    const f = vi.fn();
    expect((await sendMeta({}, { ...config, datasetId: 'abc' }, f)).category).toBe('configuration');
    expect(f).not.toHaveBeenCalled();
  });
  it('throttling codes retry no sooner than 15 minutes, honoring a longer Retry-After', () => {
    expect(classifyMetaResponse(400, { error: { code: 17 } }, null)).toMatchObject({ retryable: true, category: 'rate_limited', retry_after_ms: 900000 });
    expect(classifyMetaResponse(429, {}, '3600').retry_after_ms).toBe(3600000);
    expect(classifyMetaResponse(400, { error: { code: 80004 } }, null).category).toBe('rate_limited');
  });
  it('transient codes and 5xx retry after a minute', () => {
    expect(classifyMetaResponse(500, {}, null)).toMatchObject({ retryable: true, category: 'transient', retry_after_ms: 60000 });
    expect(classifyMetaResponse(400, { error: { code: 2 } }, null).category).toBe('transient');
    expect(classifyMetaResponse(400, { error: { code: 100, is_transient: true } }, null).category).toBe('transient');
  });
  it('token or permission errors wait for an operator fix within the bounded budget', () => {
    expect(classifyMetaResponse(400, { error: { code: 190 } }, null)).toMatchObject({ retryable: true, category: 'auth_or_permission', retry_after_ms: 900000 });
    expect(classifyMetaResponse(403, { error: { code: 200 } }, null).category).toBe('auth_or_permission');
  });
  it('invalid parameters are permanent and never retried', () => {
    expect(classifyMetaResponse(400, { error: { code: 100, error_subcode: 2804003 } }, null)).toMatchObject({ retryable: false, category: 'invalid_request' });
  });
  it('a 200 without events_received is not counted as delivered', () => {
    expect(classifyMetaResponse(200, {}, null)).toMatchObject({ success: false, retryable: true, category: 'not_received' });
  });
  it('provider messages and trace text are never retained', () => {
    const r = classifyMetaResponse(400, { error: { code: 100, message: 'contains ph=8801700000000', error_user_msg: 'x', fbtrace_id: 'y' } }, null);
    expect(JSON.stringify(r.response)).not.toMatch(/8801|fbtrace|error_user_msg/);
  });
});
