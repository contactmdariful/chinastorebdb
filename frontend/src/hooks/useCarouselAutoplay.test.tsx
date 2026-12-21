import { renderHook, act } from '@testing-library/react';
import { beforeEach, afterEach, describe, expect, it, vi } from 'vitest';
import { useCarouselAutoplay } from './useCarouselAutoplay';
import type { CarouselApi } from '@/components/ui/carousel';

describe('carousel network/visibility budget', () => {
  let observe: (entries: { isIntersecting: boolean }[]) => void;
  const autoplay = { play: vi.fn(), stop: vi.fn() };
  beforeEach(() => {
    vi.clearAllMocks();
    vi.stubGlobal('IntersectionObserver', class {
      constructor(callback: typeof observe) { observe = callback; }
      observe() {} disconnect() {}
    });
    vi.stubGlobal('matchMedia', () => ({ matches: false, addEventListener() {}, removeEventListener() {} }));
    Object.defineProperty(document, 'readyState', { configurable: true, value: 'loading' });
    Object.defineProperty(document, 'hidden', { configurable: true, value: false });
  });
  afterEach(() => { vi.unstubAllGlobals(); });
  it('starts only after load while visible and stops offscreen or on cleanup', () => {
    const api = { rootNode: () => document.body } as CarouselApi;
    const { unmount } = renderHook(() => useCarouselAutoplay(api, autoplay));
    act(() => observe([{ isIntersecting: true }]));
    expect(autoplay.play).not.toHaveBeenCalled();
    act(() => window.dispatchEvent(new Event('load')));
    expect(autoplay.play).toHaveBeenCalledTimes(1);
    act(() => observe([{ isIntersecting: false }]));
    expect(autoplay.stop).toHaveBeenCalledTimes(3);
    unmount();
    expect(autoplay.stop).toHaveBeenCalledTimes(4);
  });
});