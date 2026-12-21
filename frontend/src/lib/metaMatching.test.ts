import { describe, expect, it, vi } from 'vitest';
import { normalizeMatching, firstPartyMatching } from '../../.lovable/staging/meta-phase2/functions/_shared/metaMatching';
import { buildPayload, sha256 } from '../../.lovable/staging/meta-phase2/functions/_shared/metaPayload';
import { NOTICE_VERSION } from '../../.lovable/staging/meta-phase2/functions/_shared/metaPolicy';
import { draftMetaContext } from '../../.lovable/staging/meta-phase2/functions/_shared/metaDraftContext';
import { drainMeta, type Job } from '../../.lovable/staging/meta-phase2/functions/_shared/metaWorker';

const now = Date.parse('2026-11-22T12:00:00Z');
const consent = { id: 'synthetic-consent', version: 1, advertising: true, matching: true, withdrawn: false, gpc: false, notice_version: NOTICE_VERSION, expires_at: '2027-11-22T12:00:00Z' };
const event = { event_name: 'Purchase' as const, event_id: 'purchase_synthetic-order', occurred_at: '2026-11-22T11:59:00Z', source_url: 'https://chinastorebdb.com/product/rack', custom_data: { value: 3499, currency: 'BDT', content_ids: ['synthetic-product'], contents: [{ id: 'synthetic-product', quantity: 1, item_price: 3499 }] }, consent };
const original = { ph: '০১৭০০০০০০০০', em: ' QA+Orders@Example.Invalid ', fn: 'Mary', ln: "O’Neil-Smith", ct: 'New York', st: 'Dhaka Division', zp: '১২০৭', country: 'BD', external_id: 'Customer_CASE_Sensitive', client_user_agent: 'Synthetic shopper UA', client_ip_address: '192.0.2.10' };

describe('cookie-independent first-party Meta matching', () => {
  it('normalizes all supported available fields without changing email or external identity', () => {
    expect(normalizeMatching(original)).toEqual({ ph: '8801700000000', em: 'qa+orders@example.invalid', fn: 'mary', ln: 'oneilsmith', ct: 'newyork', st: 'dhakadivision', zp: '1207', country: 'bd', external_id: 'Customer_CASE_Sensitive', client_user_agent: 'Synthetic shopper UA', client_ip_address: '192.0.2.10' });
  });
  it('normalizes explicit international 00880 and +880 Bangladesh dialing prefixes',()=>{
    expect(normalizeMatching({ph:'00880 1700000000'}).ph).toBe('8801700000000');
    expect(normalizeMatching({ph:'+880 1700000000'}).ph).toBe('8801700000000');
  });
  it('hashes contact fields exactly once with Meta’s published Mary SHA-256 vector', async () => {
    const payload = await buildPayload(event, consent, original, now);
    expect(payload?.user_data.fn).toEqual(['6915771be1c5aa0c886870b6951b03d7eafc121fea0e80a5ea83beb7c449f4ec']);
    expect(payload?.user_data.em).toEqual([await sha256('qa+orders@example.invalid')]);
    expect(payload?.user_data.external_id).toEqual([await sha256('Customer_CASE_Sensitive')]);
    expect(payload?.user_data.client_ip_address).toBe('192.0.2.10');
    expect(payload?.user_data.client_user_agent).toBe('Synthetic shopper UA');
    expect(payload?.custom_data).toEqual(event.custom_data);
    expect(payload?.event_id).toBe('purchase_synthetic-order');
  });
  it('works without cookies and without optional visitor IP, never makes up a placeholder', async () => {
    const payload = await buildPayload(event, consent, { ...original, client_ip_address: undefined, fbp: 'fb.1.1.fake', fbc: 'fb.1.1.fake' }, now);
    expect(payload).not.toBeNull();
    expect(payload?.user_data).not.toHaveProperty('client_ip_address');
    expect(payload?.user_data).not.toHaveProperty('fbp');
    expect(payload?.user_data).not.toHaveProperty('fbc');
  });
  it('derives un-hashed fbc only from a real URL click with its original observation time',async()=>{
    const observed=now-60_000;
    const payload=await buildPayload(event,consent,{...original,fbclid:'Synthetic_Click_123456',click_observed_at:observed},now);
    expect(payload?.user_data.fbc).toBe(`fb.1.${observed}.Synthetic_Click_123456`);
    expect(payload?.user_data).not.toHaveProperty('fbp');
    const future=await buildPayload(event,consent,{...original,fbclid:'Synthetic_Click_123456',click_observed_at:now+1},now);
    expect(future?.user_data).not.toHaveProperty('fbc');
  });
  it('rejects malformed values rather than sending hashes of invalid data', () => {
    expect(normalizeMatching({ ph: '01700000000extra', em: 'not email', ct: '---', zp: 'email@bad', country: 'Bangladesh', client_ip_address: '999.1.2.3', client_user_agent: 'bad\nUA' })).toEqual({});
    expect(normalizeMatching({ client_ip_address: '0.0.0.0' })).toEqual({});
    expect(normalizeMatching({ country: 'ZZ' })).toEqual({});
    expect(normalizeMatching({ country: 'US', zp: '94035-1234' })).toEqual({country:'us',zp:'94035'});
  });
  it('uses the original visitor, not staff request values, and never maps area/address into state', () => {
    const fields = firstPartyMatching({ customer_name: 'Mary Jane Smith', customer_phone: '01700000000', customer_id: 'Customer_CASE_Sensitive', customer_address: 'Synthetic Street, not structured location' }, { email: ' QA@Example.Invalid ', city: 'Dhaka', area: 'Local neighborhood' }, { client_user_agent: 'Original visitor' });
    expect(fields).toMatchObject({ fn: 'mary', ln: 'smith', em: 'qa@example.invalid', ct: 'dhaka', country:'bd', external_id: 'Customer_CASE_Sensitive', client_user_agent: 'Original visitor' });
    expect(fields).not.toHaveProperty('st'); expect(fields).not.toHaveProperty('address');
  });
  it('captures trusted request UA and only supported optional fields, discarding cookie and forged identity fields', async () => {
    const context = await draftMetaContext(new Request('https://backend.invalid', { headers: { origin: 'https://chinastorebdb.com', 'user-agent': 'Original visitor' } }), { meta_context: { capability: 'a'.repeat(64), event_source_url: 'https://chinastorebdb.com/product/rack?email=private', client_user_agent: 'forged', fbp: 'fb.1.1.fake', matching_fields: { em: ' QA@Example.Invalid ', ct: 'Dhaka', st: 'Dhaka Division', zp: '১২০৭', country: 'BD', external_id: 'forged', address: 'unsupported' } } });
    expect(context?.client_user_agent).toBe('Original visitor');
    expect(context?.matching_fields).toEqual({ em: 'qa@example.invalid', ct: 'dhaka', st: 'dhakadivision', zp: '1207', country: 'bd' });
    expect(context).not.toHaveProperty('fbp');
    expect(context?.event_source_url).toBe('https://chinastorebdb.com/product/rack');
  });
  it('requires original website UA, event-time acceptance and current matching permission', async () => {
    expect(await buildPayload(event, consent, { ph: original.ph }, now)).toBeNull();
    expect(await buildPayload(event, { ...consent, matching: false }, original, now)).toBeNull();
    expect(await buildPayload({ ...event, consent: { ...consent, matching: false } }, consent, original, now)).toBeNull();
    expect(await buildPayload(event, { ...consent, gpc: true }, original, now)).toBeNull();
    expect(await buildPayload(event, { ...consent, withdrawn: true }, original, now)).toBeNull();
    expect(await buildPayload(event,consent,{country:'bd',client_user_agent:'Only UA, no identifier'},now)).toBeNull();
  });
  it('rejects invalid/future/expired occurrence times without replacing the original event time', async () => {
    for (const occurred_at of ['not-a-time', '2026-11-22T12:01:00Z', '2026-11-15T12:00:00Z']) {
      expect(await buildPayload({ ...event, occurred_at }, consent, original, now)).toBeNull();
    }
  });
  it('never sends matching for known children under 13',async()=>{
    expect(await buildPayload(event,consent,{...original,db:'2020-01-01'},now)).toBeNull();
  });
  it('automatic worker sends preserved BDT value/products/identity and reports only delivery counters', async () => {
    const job: Job = { ...event, id: 'job-synthetic', attempts: 1, lease_token: 'lease-synthetic', mode: 'test' };
    const send = vi.fn(async (_payload: unknown, _mode: 'live' | 'test') => ({ success: true, http_status: 200, retryable: false, retry_after_ms: 0, response: { events_received: 1 } }));
    const finish = vi.fn(async () => true);
    const result = await drainMeta({ claim: async () => [job], context: async () => ({ latest: consent, matching: original, orderStatus: 'confirmed', deleted: false, enabled: true }), finish }, send, now);
    expect(result).toEqual({ acknowledged: 1, skipped: 0, failed: 0 });
    expect(send.mock.calls[0]?.[0]).toMatchObject({ event_name: 'Purchase', event_id: 'purchase_synthetic-order', custom_data: event.custom_data });
    expect(JSON.stringify(result)).not.toContain('example.invalid');
  });
});
describe('visitor IP validation', () => {
  it('rejects internal addresses and keeps public ones', async () => {
    const { validVisitorIp } = await import('../../.lovable/staging/meta-phase2/functions/_shared/metaMatching.ts');
    for (const ip of ['10.1.2.3', '192.168.0.5', '172.20.1.1', '100.64.0.1', '169.254.1.1', 'fe80::1', 'fd00::1']) expect(validVisitorIp(ip)).toBeUndefined();
    expect(validVisitorIp('103.4.145.2')).toBe('103.4.145.2');
    expect(validVisitorIp('2001:db8::1')).toBe('2001:db8::1');
  });
});
