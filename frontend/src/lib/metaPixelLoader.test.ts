import { describe, expect, it, vi } from 'vitest';
import { scheduleMetaPixelLoad } from './metaPixelLoader';

describe('Meta script scheduling', () => {
  it('downloads at once (no wait for load, paint, idle or a touch)', async () => {
    const load = vi.fn(async () => {});
    scheduleMetaPixelLoad(load);
    await Promise.resolve();
    expect(load).toHaveBeenCalledTimes(1);
  });
  it('a cancel in the same task stops the download (consent changed)', async () => {
    const load = vi.fn(async () => {});
    const cancel = scheduleMetaPixelLoad(load);
    cancel();
    await Promise.resolve();
    expect(load).not.toHaveBeenCalled();
  });
});
