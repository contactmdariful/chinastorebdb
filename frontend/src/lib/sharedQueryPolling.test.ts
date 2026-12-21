import { QueryClient } from '@tanstack/react-query';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { ADMIN_POLL_MS, subscribeQueryPolling } from './sharedQueryPolling';

afterEach(() => { vi.useRealTimers(); vi.restoreAllMocks(); });

describe('bounded admin polling', () => {
  it('two sidebar observers share one 60-second refresh, never a 30-second refresh', () => {
    vi.useFakeTimers();
    vi.spyOn(document, 'visibilityState', 'get').mockReturnValue('visible');
    const client = new QueryClient();
    const invalidate = vi.spyOn(client, 'invalidateQueries').mockResolvedValue();
    const stopDesktop = subscribeQueryPolling(client, 'pending-orders-count');
    const stopMobile = subscribeQueryPolling(client, 'pending-orders-count');
    expect(ADMIN_POLL_MS).toBe(60_000);
    vi.advanceTimersByTime(30_000);
    expect(invalidate).not.toHaveBeenCalled();
    vi.advanceTimersByTime(30_000);
    expect(invalidate).toHaveBeenCalledTimes(1);
    expect(invalidate).toHaveBeenCalledWith({ queryKey: ['pending-orders-count'] }, { cancelRefetch: false });
    stopDesktop();
    vi.advanceTimersByTime(60_000);
    expect(invalidate).toHaveBeenCalledTimes(2);
    stopMobile();
    stopMobile();
    vi.advanceTimersByTime(60_000);
    document.dispatchEvent(new Event('visibilitychange'));
    expect(invalidate).toHaveBeenCalledTimes(2);
    client.clear();
  });
  it('hidden tabs do no polling work and refresh when visible again', () => {
    vi.useFakeTimers();
    const visibility = vi.spyOn(document, 'visibilityState', 'get').mockReturnValue('hidden');
    const client = new QueryClient();
    const invalidate = vi.spyOn(client, 'invalidateQueries').mockResolvedValue();
    const stop = subscribeQueryPolling(client, 'pending-orders-count');
    vi.advanceTimersByTime(120_000);
    expect(invalidate).not.toHaveBeenCalled();
    visibility.mockReturnValue('visible');
    document.dispatchEvent(new Event('visibilitychange'));
    expect(invalidate).toHaveBeenCalledTimes(1);
    stop();
    client.clear();
  });
});