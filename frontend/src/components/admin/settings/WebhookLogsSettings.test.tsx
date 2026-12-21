import { cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import WebhookLogsSettings, { fetchSafeWebhookLogs, SAFE_WEBHOOK_COLUMNS, safeWebhookTimestamp, toSafeWebhookLog } from './WebhookLogsSettings';

const mocks = vi.hoisted(() => ({ select: vi.fn(), mutation: vi.fn(), rows: [] as unknown[], error: null as unknown }));
vi.mock('@/integrations/supabase/client', () => ({ supabase: { from: () => {
  const chain = { select: mocks.select, order: () => chain, eq: () => chain,
    limit: () => chain, then: (resolve: (value: unknown) => unknown) => Promise.resolve({ data: mocks.rows, error: mocks.error }).then(resolve),
    insert: mocks.mutation, update: mocks.mutation, delete: mocks.mutation };
  mocks.select.mockImplementation(() => chain);
  return chain;
} } }));
const sentinel = 'PRIVATE_TOKEN_CUSTOMER_PHONE_ADDRESS_SENTINEL';
const historical = {
  id: '10000000-0000-0000-0000-000000000001', courier_code: 'steadfast',
  status_received: 'delivered', status_mapped: 'delivered', processing_result: 'success',
  created_at: '2026-11-21T19:00:00+00:00', processed_at: '2026-11-21T19:00:01Z',
  request_headers: { authorization: sentinel, cookie: sentinel, 'x-api-key': sentinel, 'x-steadfast-signature': sentinel },
  payload: { recipient_name: sentinel, phone: sentinel, address: sentinel, nested: { token: sentinel } },
  response_sent: { details: sentinel }, error_message: sentinel, ip_address: sentinel,
  order_number: sentinel, order_id: sentinel, unknown: sentinel,
};
afterEach(() => { cleanup(); vi.restoreAllMocks(); });
beforeEach(() => { mocks.select.mockClear(); mocks.mutation.mockClear(); mocks.rows = [historical]; mocks.error = null; });
describe('historical webhook diagnostic safety', () => {
  it('builds an allowlisted display model without mutating historical records', () => {
    const before = JSON.stringify(historical);
    const safe = toSafeWebhookLog(historical);
    expect(safe).toEqual({ id: historical.id, courier: 'steadfast', receivedStatus: 'delivered', mappedStatus: 'delivered', result: 'success', createdAt: '2026-11-21T19:00:00.000Z', processedAt: '2026-11-21T19:00:01.000Z' });
    expect(JSON.stringify(safe)).not.toContain(sentinel);
    expect(JSON.stringify(historical)).toBe(before);
  });
  it('excludes every sensitive historical column from the actual query and returned data', async () => {
    const logs = await fetchSafeWebhookLogs('all', 'all');
    expect(mocks.select).toHaveBeenCalledWith('id,courier_code,status_received,status_mapped,processing_result,created_at,processed_at');
    for (const column of ['payload', 'request_headers', 'response_sent', 'error_message', 'ip_address', 'order_id', 'order_number']) expect(SAFE_WEBHOOK_COLUMNS.split(',')).not.toContain(column);
    expect(JSON.stringify(logs)).not.toContain(sentinel);
    expect(mocks.mutation).not.toHaveBeenCalled();
  });
  it('omits arbitrary provider, result, status and invalid timestamp values', () => {
    expect(toSafeWebhookLog({ ...historical, courier_code: sentinel, status_received: sentinel, status_mapped: sentinel, processing_result: sentinel, created_at: sentinel, processed_at: '2026-02-31T19:00:00Z' })).toMatchObject({ courier: null, receivedStatus: null, mappedStatus: null, result: null, createdAt: null, processedAt: null });
    expect(toSafeWebhookLog(null)).toBeNull();
    expect(toSafeWebhookLog({ ...historical, id: sentinel })).toBeNull();
  });
  it.each(['not-a-date', '2026-02-31T01:00:00Z', '2026-13-01T01:00:00Z', '2026-11-21T99:00:00Z', '2026-11-21T24:00:00Z'])('rejects malformed timestamp %s', value => {
    expect(safeWebhookTimestamp(value)).toBeNull();
  });
  it('never renders or caches historical secrets in collapsed or expanded details', async () => {
    const fetchSpy = vi.spyOn(globalThis, 'fetch').mockImplementation(() => { throw new Error('External request forbidden'); });
    const consoleSpy = vi.spyOn(console, 'log');
    const client = new QueryClient({ defaultOptions: { queries: { retry: false } } });
    const view = render(<QueryClientProvider client={client}><WebhookLogsSettings /></QueryClientProvider>);
    await screen.findByRole('button', { name: 'View webhook diagnostics' });
    expect(document.body.textContent).not.toContain(sentinel);
    fireEvent.click(screen.getByRole('button', { name: 'View webhook diagnostics' }));
    await screen.findByRole('dialog');
    expect(document.body.textContent).not.toContain(sentinel);
    expect(JSON.stringify(client.getQueryData(['webhook-logs-safe-v1', 'all', 'all']))).not.toContain(sentinel);
    expect(consoleSpy.mock.calls.flat().join(' ')).not.toContain(sentinel);
    expect(mocks.mutation).not.toHaveBeenCalled();
    expect(fetchSpy).not.toHaveBeenCalled();
    view.unmount(); client.clear();
  });
  it('sanitizes database fetch errors instead of exposing error details', async () => {
    mocks.error = { message: sentinel };
    await expect(fetchSafeWebhookLogs('all', 'all')).rejects.toThrow('Webhook diagnostics could not be loaded');
  });
});
