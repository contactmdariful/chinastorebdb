import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import { clientIpHint, clientIpHintSettled, knownClientIpHint, resetClientIpHintForTests } from './clientIpHint';

const answer = (ip: string) => Promise.resolve({ ok: true, json: () => Promise.resolve({ ip }) } as Response);

describe('client IPv6 hint for the server copy of events', () => {
  beforeEach(() => { resetClientIpHintForTests(); });
  afterEach(() => { vi.unstubAllGlobals(); vi.useRealTimers(); });

  it('remembers an IPv6 answer for the session', async () => {
    const f = vi.fn(() => answer('2400:cb00:1::7'));
    vi.stubGlobal('fetch', f);
    expect(await clientIpHint()).toBe('2400:cb00:1::7');
    expect(knownClientIpHint()).toBe('2400:cb00:1::7');
    expect(clientIpHintSettled()).toBe(true);
    await clientIpHint();
    expect(f).toHaveBeenCalledTimes(1);
  });
  it('an IPv4 answer means no IPv6: settled, nothing to send, no second lookup', async () => {
    const f = vi.fn(() => answer('103.72.64.103'));
    vi.stubGlobal('fetch', f);
    expect(await clientIpHint()).toBeNull();
    expect(clientIpHintSettled()).toBe(true);
    await clientIpHint();
    expect(f).toHaveBeenCalledTimes(1);
  });
  it('a failed lookup is not remembered as "no IPv6"', async () => {
    vi.useFakeTimers();
    const f = vi.fn().mockRejectedValueOnce(new Error('offline')).mockImplementation(() => answer('2400:cb00:1::7'));
    vi.stubGlobal('fetch', f);
    expect(await clientIpHint()).toBeNull();
    expect(clientIpHintSettled()).toBe(false);
    expect(await clientIpHint()).toBeNull(); // not retried straight away
    vi.advanceTimersByTime(16000);
    expect(await clientIpHint()).toBe('2400:cb00:1::7');
    expect(f).toHaveBeenCalledTimes(2);
  });
});
