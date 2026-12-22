import { describe, it, expect, vi, afterEach } from 'vitest';
import { buttonName, startEngagement, VIDEO_EVENT } from './engagement';
import { trackMetaEvent } from '@/lib/metaPixel';
import { safeCustomData } from '@/lib/metaPolicy';

vi.mock('@/lib/metaPixel', () => ({ trackMetaEvent: vi.fn() }));
afterEach(() => { document.body.innerHTML = ''; vi.useRealTimers(); vi.mocked(trackMetaEvent).mockClear(); });

describe('landing engagement tracking', () => {
  it('names a pressed button, but nothing the buyer typed inside the form', () => {
    document.body.innerHTML = '<button id="a"> অর্ডার করুন </button><div data-inline-checkout><button id="b">House 5, Road 2</button><button id="c" type="submit">কনফার্ম</button></div>';
    expect(buttonName(document.getElementById('a'))).toBe('অর্ডার করুন');
    expect(buttonName(document.getElementById('b'))).toBe('');
    expect(buttonName(document.getElementById('c'))).toBe('কনফার্ম');
  });
  it('counts time, button and video steps once each', () => {
    vi.useFakeTimers();
    document.body.innerHTML = '<button id="a">Buy</button>';
    const stop = startEngagement(() => ['p1']);
    vi.advanceTimersByTime(31_000);
    document.getElementById('a')!.click();
    document.getElementById('a')!.click();
    window.dispatchEvent(new CustomEvent(VIDEO_EVENT, { detail: { id: 'yt', percent: 60 } }));
    window.dispatchEvent(new CustomEvent(VIDEO_EVENT, { detail: { id: 'yt', percent: 60 } }));
    stop();
    const names = vi.mocked(trackMetaEvent).mock.calls.map((c) => c[0]);
    expect(names).toEqual(['TimeOnPage', 'TimeOnPage', 'Subscribe', 'VideoPlay', 'VideoProgress', 'VideoProgress']);
  });
  it('keeps the event details on the way out', () => {
    expect(safeCustomData({ seconds: 30, percent: 50, button_name: 'Buy', content_name: 'Item' })).toMatchObject({ seconds: 30, percent: 50, button_name: 'Buy', content_name: 'Item' });
  });
});
