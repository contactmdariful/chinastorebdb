import { test } from 'node:test';
import assert from 'node:assert/strict';
import { createPublicResponseCache } from './public-response-cache.mjs';

const origin = 'https://example.supabase.co';
const headers = { authorization: 'Bearer public-key', accept: 'application/json' };
test('concurrent public queries share one request within a build', async () => {
  let calls = 0;
  const cache = createPublicResponseCache({ origin, anonKey: 'public-key', fetchImpl: async () => {
    calls++; return new Response('[{"id":"p1"}]');
  } });
  const url = `${origin}/rest/v1/products?select=id`;
  const results = await Promise.all([cache.respond(url, 'GET', headers), cache.respond(url, 'GET', headers)]);
  assert.equal(calls, 1);
  assert.equal(results[0].body, '[{"id":"p1"}]');
  assert.deepEqual(results[0], results[1]);
});
test('orders, customers, signed-in users and writes bypass the public cache', async () => {
  const cache = createPublicResponseCache({ origin, anonKey: 'public-key', fetchImpl: () => { throw new Error('Must not fetch'); } });
  for (const table of ['orders', 'customers', 'order_items', 'customer_auth_tokens']) {
    assert.equal(await cache.respond(`${origin}/rest/v1/${table}`, 'GET', headers), null);
  }
  assert.equal(await cache.respond(`${origin}/rest/v1/products`, 'POST', headers), null);
  assert.equal(await cache.respond(`${origin}/rest/v1/products`, 'GET', { authorization: 'Bearer user-token' }), null);
});
test('failed responses are retried rather than cached', async () => {
  let calls = 0;
  const cache = createPublicResponseCache({ origin, anonKey: 'public-key', fetchImpl: async () => {
    calls++; return new Response('{}', { status: calls === 1 ? 503 : 200 });
  } });
  const url = `${origin}/rest/v1/products`;
  assert.equal((await cache.respond(url, 'GET', headers)).status, 503);
  assert.equal((await cache.respond(url, 'GET', headers)).status, 200);
  assert.equal(calls, 2);
});
test('ranges and response formats have separate cache entries', async () => {
  let calls = 0;
  const cache = createPublicResponseCache({ origin, anonKey: 'public-key', fetchImpl: async () => {
    calls++; return new Response('[]');
  } });
  const url = `${origin}/rest/v1/products`;
  await cache.respond(url, 'GET', headers);
  await cache.respond(url, 'GET', { ...headers, range: '0-4' });
  await cache.respond(url, 'GET', { ...headers, accept: 'application/vnd.pgrst.object+json' });
  assert.equal(calls, 3);
});test('public-table preflights are answered in the build; others are not', () => {
  const cache = createPublicResponseCache({ origin, anonKey: 'public-key', fetchImpl: () => { throw new Error('Must not fetch'); } });
  const ok = cache.preflight(`${origin}/rest/v1/products?select=id`, 'OPTIONS');
  assert.equal(ok.status, 204);
  assert.match(ok.headers['access-control-allow-headers'], /apikey/);
  assert.equal(cache.preflight(`${origin}/rest/v1/orders`, 'OPTIONS'), null);
  assert.equal(cache.preflight(`${origin}/rest/v1/rpc/place_storefront_order`, 'OPTIONS'), null);
  assert.equal(cache.preflight('https://other.example/rest/v1/products', 'OPTIONS'), null);
  assert.equal(cache.preflight(`${origin}/rest/v1/products`, 'GET'), null);
});
test('anonymous reads using the app key are cached even when it differs from the build env key', async () => {
  let calls = 0; let sent;
  const cache = createPublicResponseCache({ origin, anonKey: 'env-key', fetchImpl: async (_u, init) => { calls++; sent = init.headers; return new Response('[]'); } });
  const app = { authorization: 'Bearer app-key', apikey: 'app-key', accept: 'application/json' };
  const url = `${origin}/rest/v1/banners?select=id`;
  await cache.respond(url, 'GET', app); await cache.respond(url, 'GET', app);
  assert.equal(calls, 1);
  assert.equal(sent.apikey, 'app-key');
  assert.equal(sent.authorization, 'Bearer app-key');
  // A signed-in session (user JWT differs from apikey) still bypasses.
  assert.equal(await cache.respond(url, 'GET', { authorization: 'Bearer user-jwt', apikey: 'app-key' }), null);
});
