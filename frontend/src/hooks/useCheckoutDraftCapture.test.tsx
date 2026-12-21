import { act, renderHook, cleanup } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { useCheckoutDraftCapture } from './useCheckoutDraftCapture';
import { DraftCaptureQueue, draftPayload, type DraftSnapshot } from '@/lib/checkoutDraftCapture';

const send = vi.hoisted(() => vi.fn());
vi.mock('@/services/saveCheckoutDraft', () => ({ saveAbandonedCheckout: send }));
vi.mock('@/lib/deviceId', () => ({ getDeviceId: () => 'isolated-test-device' }));
// Synthetic values are used ONLY with mocked transport, never sent to a provider.
const snapshot: DraftSnapshot = { phone: '01700000000', name: '', address: '', shippingZone: 'outside_dhaka',
  items: [{ productId: '10000000-0000-4000-8000-000000000001', productName: 'Test fixture', price: 3499, quantity: 1 }] };
const success = { data: { success: true, saved: true }, error: null };

beforeEach(() => { vi.useFakeTimers(); send.mockReset().mockResolvedValue(success); });
afterEach(() => { cleanup(); vi.useRealTimers(); });

describe('phone-first checkout draft capture', () => {
  it('saves a valid BD phone with blank name/address after exactly 1500ms', async () => {
    renderHook(() => useCheckoutDraftCapture(snapshot, true, false));
    await act(() => vi.advanceTimersByTimeAsync(1499));
    expect(send).not.toHaveBeenCalled();
    await act(() => vi.advanceTimersByTimeAsync(1));
    expect(send).toHaveBeenCalledTimes(1);
    expect(send.mock.calls[0][0]).toMatchObject({ phone: '01700000000', name: '', address: '', shipping_zone: 'outside_dhaka' });
  });
  it.each(['01200000000', '0170000000', '017000000000', 'invalid'])('does not save invalid BD number %s', async phone => {
    renderHook(() => useCheckoutDraftCapture({ ...snapshot, phone }, true, false));
    await act(() => vi.advanceTimersByTimeAsync(5000));
    expect(send).not.toHaveBeenCalled();
  });
  it('updates name, address, selected zone and quantity on the same session draft without a minute cooldown', async () => {
    const { rerender } = renderHook(({ value }) => useCheckoutDraftCapture(value, true, false), { initialProps: { value: snapshot } });
    await act(() => vi.advanceTimersByTimeAsync(1500));
    const id = send.mock.calls[0][0].draft_id;
    rerender({ value: { ...snapshot, name: 'Fixture', address: 'Fixture address', shippingZone: 'inside_dhaka',
      items: [{ ...snapshot.items[0], quantity: 2 }] } });
    await act(() => vi.advanceTimersByTimeAsync(1500));
    expect(send).toHaveBeenCalledTimes(2);
    expect(send.mock.calls[1][0]).toMatchObject({ draft_id: id, name: 'Fixture', address: 'Fixture address',
      shipping_zone: 'inside_dhaka', cart_data: [expect.objectContaining({ quantity: 2 })] });
  });
  it('flushes immediately on dialog close before the debounce elapses', async () => {
    const { rerender } = renderHook(({ active }) => useCheckoutDraftCapture(snapshot, active, false), { initialProps: { active: true } });
    rerender({ active: false });
    await act(async () => {});
    expect(send).toHaveBeenCalledTimes(1);
    expect(send.mock.calls[0][1]).toEqual({ keepalive: true });
  });
  it('flushes on pagehide without waiting for debounce', async () => {
    renderHook(() => useCheckoutDraftCapture(snapshot, true, false));
    await act(async () => window.dispatchEvent(new Event('pagehide')));
    expect(send).toHaveBeenCalledTimes(1);
    expect(send.mock.calls[0][1]).toEqual({ keepalive: true });
  });
  it('never starts capture while the checkout is submitting', async () => {
    renderHook(() => useCheckoutDraftCapture(snapshot, true, true));
    await act(() => vi.advanceTimersByTimeAsync(5000));
    await act(async () => window.dispatchEvent(new Event('pagehide')));
    expect(send).not.toHaveBeenCalled();
  });
  it('retries a resolved HTTP error rather than treating it as saved', async () => {
    send.mockResolvedValueOnce({ data: null, error: new Error('HTTP 500') });
    renderHook(() => useCheckoutDraftCapture(snapshot, true, false));
    await act(() => vi.advanceTimersByTimeAsync(5000));
    expect(send).toHaveBeenCalledTimes(2);
  });
  it('does not resend unchanged successful data on the bounded retry', async () => {
    renderHook(() => useCheckoutDraftCapture(snapshot, true, false));
    await act(() => vi.advanceTimersByTimeAsync(5000));
    expect(send).toHaveBeenCalledTimes(1);
  });
  it('normalizes Bangla digits without requiring name/address', () => {
    expect(draftPayload({ ...snapshot, phone: '০১৭০০০০০০০০' }, 'id', 'device')?.phone).toBe('01700000000');
  });
});

describe('draft queue isolation', () => {
  it('does not repeat the same in-flight payload on close', async () => {
    let resolve: (value: typeof success) => void = () => {};
    send.mockReturnValueOnce(new Promise<typeof success>(done => { resolve = done; }));
    const queue = new DraftCaptureQueue(send);
    const body = draftPayload(snapshot, 'id', 'device');
    if (!body) throw new Error('fixture invalid');
    const saving = queue.save(body);
    void queue.save(body, true);
    resolve(success);
    await saving;
    expect(send).toHaveBeenCalledTimes(1);
  });
  it('serializes edits behind an in-flight save and retains the latest quantity', async () => {
    let resolve: (value: typeof success) => void = () => {};
    const first = new Promise<typeof success>(done => { resolve = done; });
    send.mockReturnValueOnce(first);
    const queue = new DraftCaptureQueue(send);
    const body = draftPayload(snapshot, 'id', 'device');
    if (!body) throw new Error('fixture invalid');
    const saving = queue.save(body);
    void queue.save({ ...body, cart_data: [{ ...body.cart_data[0], quantity: 2 }] }, true);
    expect(send).toHaveBeenCalledTimes(1);
    resolve(success);
    await saving;
    expect(send).toHaveBeenCalledTimes(2);
    expect(send.mock.calls[1][0].cart_data[0].quantity).toBe(2);
  });
  it('waits only inside background conversion for in-flight capture, not on the order path', async () => {
    let resolve: (value: typeof success) => void = () => {};
    send.mockReturnValueOnce(new Promise<typeof success>(done => { resolve = done; }));
    const queue = new DraftCaptureQueue(send);
    const body = draftPayload(snapshot, 'id', 'device');
    if (!body) throw new Error('fixture invalid');
    void queue.save(body);
    const converting = queue.convert('id', 'device', 'saved-order');
    expect(send).toHaveBeenCalledTimes(1);
    resolve(success);
    await converting;
    expect(send.mock.calls[1][0]).toEqual({ action: 'convert', draft_id: 'id', device_id: 'device', order_id: 'saved-order' });
    await queue.save(body);
    expect(send).toHaveBeenCalledTimes(2);
  });
});