import { describe, it, expect, vi } from 'vitest';
import { purchaseAdminHandler } from '../../.lovable/staging/meta-phase2/functions/_shared/metaPurchaseAdmin';
const id = '00000000-0000-4000-a000-000000000001';
const request = (body: unknown) => new Request('https://local.invalid', { method: 'POST', body: JSON.stringify(body) });
describe('staged Purchase admin endpoint', () => {
  it('rejects unauthenticated retries before touching the queue', async () => {
    const retry = vi.fn(); const states = vi.fn();
    const handler = purchaseAdminHandler({ authenticate: async () => false, configured: async () => true, states, retry }, {});
    expect((await handler(request({ action: 'retry', order_id: id }))).status).toBe(403); expect(retry).not.toHaveBeenCalled();
  });
  it('configuration failure cannot send or enqueue an event', async () => {
    const retry = vi.fn(); const handler = purchaseAdminHandler({ authenticate: async () => true, configured: async () => false, states: vi.fn(), retry }, {});
    expect((await handler(request({ action: 'retry', order_id: id }))).status).toBe(409); expect(retry).not.toHaveBeenCalled();
  });
  it('returns a rejected retry as failure, not success', async () => {
    const handler = purchaseAdminHandler({ authenticate: async () => true, configured: async () => true, states: vi.fn(), retry: async () => ({ accepted: false, reason: 'consent_unavailable' }) }, {});
    const response = await handler(request({ action: 'retry', order_id: id })); expect(response.status).toBe(409); expect(await response.json()).toEqual({ accepted: false, reason: 'consent_unavailable' });
  });
  it('bounds and deduplicates the requested order IDs', async () => {
    const states = vi.fn(async () => []); const handler = purchaseAdminHandler({ authenticate: async () => true, configured: async () => true, states, retry: vi.fn() }, {});
    expect((await handler(request({ action: 'status', order_ids: Array(51).fill(id) }))).status).toBe(400);
    expect((await handler(request({ action: 'status', order_ids: [id, id] }))).status).toBe(200); expect(states).toHaveBeenCalledWith([id]);
  });
});