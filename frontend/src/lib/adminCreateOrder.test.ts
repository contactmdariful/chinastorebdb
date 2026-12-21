import { describe, expect, it, vi } from 'vitest';
const mocks = vi.hoisted(() => ({ rpc: vi.fn() }));
vi.mock('@/integrations/supabase/client', () => ({ supabase: { rpc: mocks.rpc } }));
import { createManualOrder, type ManualOrderRequest } from './adminCreateOrder';
const request: ManualOrderRequest = { name: 'QA', phone: '01700000000', address: 'Sandbox', shipping_zone: 'outside_dhaka', discount_amount: 25, discount_note: 'Manual discount', notes: null, fb_click_id: null, fb_source: null, fbp: null, fbc: null, items: [{ product_id: 'product', variant_id: 'variant', quantity: 2 }] };
describe('authoritative manual order boundary', () => {
  it('submits identifiers and quantities without client prices or shipping', async () => {
    mocks.rpc.mockResolvedValueOnce({ data: { id: 'saved', order_number: '205', subtotal: 300, shipping_cost: 0, total: 275 }, error: null });
    const saved = await createManualOrder(request);
    expect(mocks.rpc).toHaveBeenLastCalledWith('admin_create_order', { _request: request });
    expect(saved).toMatchObject({ id: 'saved', total: 275, shipping_cost: 0 });
    expect(mocks.rpc.mock.calls[0][1]._request).not.toHaveProperty('total');
    expect(mocks.rpc.mock.calls[0][1]._request).not.toHaveProperty('shipping_cost');
  });
  it('missing migration fails without falling back to browser writes', async () => {
    mocks.rpc.mockResolvedValueOnce({ data: null, error: { code: 'PGRST202', message: 'Missing function' } });
    await expect(createManualOrder(request)).rejects.toThrow('awaiting the approved database update');
  });
});