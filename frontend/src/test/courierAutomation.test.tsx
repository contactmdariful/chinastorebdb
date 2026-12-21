import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { renderHook, waitFor } from '@testing-library/react';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import type { ReactNode } from 'react';
import { warmCourierRating } from '../../supabase/functions/_shared/courierRatingWarmup';
import { AUTO_RATING_LIMIT, useAutoCourierRatings } from '@/hooks/useAutoCourierRatings';
import { checkCourierStatusAfterBooking, CHECK_AFTER_BOOKING_MS } from '@/lib/courierCheckAfterBooking';

describe('courier rating warm-up after checkout', () => {
  const ok = () => vi.fn(async () => new Response('{}'));
  it('runs once for a new order and uses the cached lookup (no skipCache)', async () => {
    const f = ok();
    await warmCourierRating({ success: true, idempotent: false, orderId: 'o1' }, '01712345678', 'https://x.invalid', 'anon', f);
    expect(f).toHaveBeenCalledTimes(1);
    const [url, init] = f.mock.calls[0] as unknown as [string, RequestInit];
    expect(url).toBe('https://x.invalid/functions/v1/check-courier-history');
    expect(JSON.parse(String(init.body))).toEqual({ phone: '01712345678' });
  });
  it('skips replays, failures and invalid phones', async () => {
    const f = ok();
    await warmCourierRating({ success: true, idempotent: true }, '01712345678', 'u', 'a', f);
    await warmCourierRating({ success: false, idempotent: false }, '01712345678', 'u', 'a', f);
    await warmCourierRating({ success: true, idempotent: false }, '123', 'u', 'a', f);
    expect(f).not.toHaveBeenCalled();
  });
  it('never throws when the rating service fails', async () => {
    const spy = vi.spyOn(console, 'error').mockImplementation(() => {});
    await expect(warmCourierRating({ success: true, idempotent: false }, '01712345678', 'u', 'a', vi.fn(async () => { throw new Error('down'); }))).resolves.toBeUndefined();
    spy.mockRestore();
  });
});

describe('admin list fills missing ratings', () => {
  const wrapper = ({ children }: { children: ReactNode }) => <QueryClientProvider client={new QueryClient()}>{children}</QueryClientProvider>;
  it('fetches only missing phones, sequentially, at most the limit, and never repeats a phone', async () => {
    const calls: string[] = [];
    let active = 0; let maxActive = 0;
    const refresh = vi.fn(async (phone: string, _id: string, force?: boolean) => {
      expect(force).toBe(false);
      active++; maxActive = Math.max(maxActive, active); calls.push(phone);
      await new Promise(r => setTimeout(r, 1)); active--;
    });
    const phones = Array.from({ length: AUTO_RATING_LIMIT + 5 }, (_, i) => `88017000000${String(i).padStart(2, '0')}`);
    const props = { accountId: 'u1', phones, cachedPhones: new Set([phones[0]]), ready: true, refresh };
    const { rerender } = renderHook((p) => useAutoCourierRatings(p), { initialProps: props, wrapper });
    await waitFor(() => expect(calls).toHaveLength(AUTO_RATING_LIMIT));
    expect(calls).not.toContain(phones[0]);
    expect(maxActive).toBe(1);
    rerender({ ...props, cachedPhones: new Set([phones[0]]) });
    await new Promise(r => setTimeout(r, 20));
    expect(new Set(calls).size).toBe(calls.length);
  });
  it('waits until the cache read has finished', () => {
    const refresh = vi.fn(async () => {});
    renderHook(() => useAutoCourierRatings({ accountId: 'u1', phones: ['8801700000001'], cachedPhones: new Set(), ready: false, refresh }), { wrapper });
    expect(refresh).not.toHaveBeenCalled();
  });
});

describe('courier status check after booking', () => {
  beforeEach(() => { vi.useFakeTimers(); });
  afterEach(() => { vi.useRealTimers(); });
  it('reads the first courier status once, batching bookings made together', async () => {
    const invoke = vi.fn(async () => ({}));
    checkCourierStatusAfterBooking('a', undefined, invoke);
    checkCourierStatusAfterBooking('b', undefined, invoke);
    checkCourierStatusAfterBooking('a', undefined, invoke);
    expect(invoke).not.toHaveBeenCalled();
    await vi.advanceTimersByTimeAsync(CHECK_AFTER_BOOKING_MS + 10);
    expect(invoke).toHaveBeenCalledTimes(1);
    expect(invoke).toHaveBeenCalledWith(['a', 'b']);
  });
  it('a failed check is silent', async () => {
    const invoke = vi.fn(async () => { throw new Error('busy'); });
    checkCourierStatusAfterBooking('c', undefined, invoke);
    await vi.advanceTimersByTimeAsync(CHECK_AFTER_BOOKING_MS + 10);
    expect(invoke).toHaveBeenCalledTimes(1);
  });
});
