import { beforeEach, afterEach, describe, expect, it, vi } from 'vitest';
const { invoke, metaSnapshot } = vi.hoisted(() => ({ invoke: vi.fn(), metaSnapshot:vi.fn(()=>null) }));
vi.mock('@/integrations/supabase/client', () => ({ supabase: { functions: { invoke } } }));
vi.mock('@/lib/metaConsent',async load=>({...await load<typeof import('@/lib/metaConsent')>(),checkoutMetaContextSnapshot:metaSnapshot}));
import { clearOrderRequestId, submitStorefrontOrder, type OrderSubmissionInput } from './orderSubmission';
const saved = { success: true, orderId: '00000000-0000-4000-a000-000000000001', customerId: 'customer', orderNumber: '123', subtotal: 3499, shippingCost: 0, total: 3499 };
const input = { name: 'Test', phone: '01700000000', address: 'Test address', shippingZone: 'inside_dhaka', items: [], deviceId: '', requiresAdvancePayment: false, advancePaymentAmount: 0, riskScore: 0, isFlagged: false } as OrderSubmissionInput;
describe('checkout retries', () => {
 beforeEach(() => { vi.useFakeTimers(); invoke.mockReset(); metaSnapshot.mockReset();metaSnapshot.mockReturnValue(null);sessionStorage.clear(); clearOrderRequestId(); });
 afterEach(() => vi.useRealTimers());
 it('accepts original response after the retry starts', async () => {
  invoke.mockImplementationOnce(() => new Promise(resolve => setTimeout(() => resolve({ data: { ...saved, orderNumber: 'original' } }), 9000)));
  invoke.mockImplementationOnce(() => new Promise(resolve => setTimeout(() => resolve({ data: { ...saved, orderNumber: 'retry' } }), 7000)));
  const result = submitStorefrontOrder(input);
  await vi.advanceTimersByTimeAsync(9000);
  expect((await result).orderNumber).toBe('original');
  expect(invoke.mock.calls[0][1].body.request_id).toBe(invoke.mock.calls[1][1].body.request_id);
 });
 it('does not retry fast successful requests', async () => {
  invoke.mockResolvedValue({ data: { ...saved, orderNumber: 'fast' } });
  await submitStorefrontOrder(input);
  await vi.advanceTimersByTimeAsync(21000);
  expect(invoke).toHaveBeenCalledTimes(1);
 });
 it('a failed tracking snapshot cannot delay or fail order saving',async()=>{
  metaSnapshot.mockImplementation(()=>{throw new Error('synthetic tracking failure');});
  invoke.mockResolvedValue({data:saved});
  const result=submitStorefrontOrder(input);
  expect(invoke).toHaveBeenCalledTimes(1);
  expect(invoke.mock.calls[0][1].body.meta_context).toBeNull();
  await expect(result).resolves.toMatchObject({orderId:saved.orderId,total:3499});
 });
 it('immediately retries an uncertain network failure with the same request ID', async () => {
  invoke.mockResolvedValueOnce({ error: { message: 'Network disconnected' } }).mockResolvedValueOnce({ data: saved });
  expect((await submitStorefrontOrder(input)).orderId).toBe(saved.orderId);
  expect(invoke).toHaveBeenCalledTimes(2);
  expect(invoke.mock.calls[0][1].body.request_id).toBe(invoke.mock.calls[1][1].body.request_id);
 });
 it('does not resubmit a server-rejected order', async () => {
  invoke.mockResolvedValue({ data: { success: false, error_code: 'CUSTOMER_BLOCKED', message: 'Blocked' } });
  await expect(submitStorefrontOrder(input)).rejects.toMatchObject({ errorCode: 'CUSTOMER_BLOCKED', uncertain: false });
  await vi.advanceTimersByTimeAsync(21000);
  expect(invoke).toHaveBeenCalledTimes(1);
 });
 it('joins duplicate submissions while the first request is saving', async () => {
  invoke.mockImplementation(() => new Promise(resolve => setTimeout(() => resolve({ data: saved }), 5000)));
  const first = submitStorefrontOrder(input);
  const second = submitStorefrontOrder(input);
  expect(second).toBe(first);
  await vi.advanceTimersByTimeAsync(5000);
  expect((await first).orderId).toBe(saved.orderId);
  expect(invoke).toHaveBeenCalledTimes(1);
 });
 it('never accepts malformed success data and keeps identity for recovery', async () => {
  invoke.mockResolvedValue({ data: { success: true } });
  await expect(submitStorefrontOrder(input)).rejects.toMatchObject({ uncertain: true, errorCode: 'ORDER_OUTCOME_UNKNOWN' });
  const id = invoke.mock.calls[0][1].body.request_id;
  invoke.mockResolvedValue({ data: saved });
  await submitStorefrontOrder(input);
  expect(invoke.mock.calls[2][1].body.request_id).toBe(id);
 });
 it('marks timeout unknown and reuses the original identity on the next check', async () => {
  invoke.mockImplementation(() => new Promise(() => {}));
  const result = submitStorefrontOrder(input);
  const rejection = expect(result).rejects.toMatchObject({ uncertain: true });
  await vi.advanceTimersByTimeAsync(20000);
  await rejection;
  const id = invoke.mock.calls[0][1].body.request_id;
  invoke.mockResolvedValue({ data: saved });
  await submitStorefrontOrder(input);
  expect(invoke.mock.calls[2][1].body.request_id).toBe(id);
 });
 it('does not discard a saving original when the speculative retry is rejected', async () => {
  invoke.mockImplementationOnce(() => new Promise(resolve => setTimeout(() => resolve({ data: saved }), 10000)));
  invoke.mockResolvedValueOnce({ data: { success: false, error_code: 'ORDER_FAILED', message: 'Rejected backup' } });
  const result = submitStorefrontOrder(input);
  await vi.advanceTimersByTimeAsync(10000);
  expect((await result).orderId).toBe(saved.orderId);
 });
 it('keeps the same identity if session storage is blocked', async () => {
  const storage = vi.spyOn(Storage.prototype, 'getItem').mockImplementation(() => { throw new Error('blocked'); });
  invoke.mockResolvedValue({ error: { message: 'offline' } });
  await expect(submitStorefrontOrder(input)).rejects.toMatchObject({ uncertain: true });
  const id = invoke.mock.calls[0][1].body.request_id;
  invoke.mockResolvedValue({ data: saved }); await submitStorefrontOrder(input);
  expect(invoke.mock.calls[2][1].body.request_id).toBe(id); storage.mockRestore();
 });
});
