import { act, fireEvent, render } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import ProductGallery, { GALLERY_AUTOPLAY_MS } from '@/components/product/ProductGallery';
import type { ProductImage } from '@/types/database';

const img = (n: number): ProductImage => ({
  id: `i${n}`, product_id: 'p', image_url: `https://x.supabase.co/storage/v1/object/public/product-images/${n}.webp`,
  alt_text: null, sort_order: n, created_at: '',
} as ProductImage);

const track = (c: HTMLElement) => c.querySelector('[data-gallery-track]') as HTMLElement | null;

describe('product gallery autoplay', () => {
  beforeEach(() => {
    vi.useFakeTimers();
    globalThis.IntersectionObserver = class {
      constructor(private cb: IntersectionObserverCallback) {}
      observe() { this.cb([{ isIntersecting: true } as IntersectionObserverEntry], this as unknown as IntersectionObserver); }
      disconnect() {}
      unobserve() {}
      takeRecords() { return []; }
      root = null; rootMargin = ''; thresholds = [];
    } as unknown as typeof IntersectionObserver;
  });
  afterEach(() => vi.useRealTimers());

  it('slides to the next photo every 3 s and wraps around', () => {
    const { container } = render(<ProductGallery images={[img(1), img(2), img(3)]} productName="Rack" />);
    expect(track(container)?.style.transform).toBe('translateX(-0%)');
    // Only the first photo is requested before autoplay needs the next one.
    expect(container.querySelectorAll('[data-gallery-track] img')).toHaveLength(2);
    act(() => { vi.advanceTimersByTime(GALLERY_AUTOPLAY_MS); });
    expect(track(container)?.style.transform).toBe('translateX(-100%)');
    act(() => { vi.advanceTimersByTime(GALLERY_AUTOPLAY_MS); });
    expect(track(container)?.style.transform).toBe('translateX(-200%)');
    act(() => { vi.advanceTimersByTime(GALLERY_AUTOPLAY_MS); });
    expect(track(container)?.style.transform).toBe('translateX(-0%)');
  });

  it('does not slide with a single photo', () => {
    const { container } = render(<ProductGallery images={[img(1)]} productName="Rack" />);
    act(() => { vi.advanceTimersByTime(GALLERY_AUTOPLAY_MS * 3); });
    expect(track(container)?.style.transform).toBe('translateX(-0%)');
  });

  it('pauses after the customer touches or picks a photo', () => {
    const { container, getByLabelText } = render(<ProductGallery images={[img(1), img(2), img(3)]} productName="Rack" />);
    fireEvent.click(getByLabelText('Show product image 3', { selector: 'button.flex-shrink-0' }));
    expect(track(container)?.style.transform).toBe('translateX(-200%)');
    act(() => { vi.advanceTimersByTime(GALLERY_AUTOPLAY_MS * 2); });
    expect(track(container)?.style.transform).toBe('translateX(-200%)');
    // Resumes after the 8 s pause: the 9 s tick wraps to the first photo.
    act(() => { vi.advanceTimersByTime(GALLERY_AUTOPLAY_MS); });
    expect(track(container)?.style.transform).toBe('translateX(-0%)');
  });

  it('keeps the first photo as the high-priority (LCP) image', () => {
    const { container } = render(<ProductGallery images={[img(1), img(2)]} productName="Rack" />);
    const first = container.querySelector('[data-gallery-track] img');
    expect(first?.getAttribute('fetchpriority')).toBe('high');
    expect(container.querySelectorAll('img[fetchpriority="high"]')).toHaveLength(1);
  });
});
