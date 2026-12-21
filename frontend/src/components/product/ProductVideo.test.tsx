import { cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import ProductVideo from './ProductVideo';

afterEach(() => {
  cleanup();
  vi.restoreAllMocks();
  vi.useRealTimers();
  vi.unstubAllGlobals();
  delete (window as unknown as { __PRERENDER_CAPTURE__?: boolean }).__PRERENDER_CAPTURE__;
});

describe('audible product video playback', () => {
  it.each(['https://youtu.be/abcdefghijk', 'https://vimeo.com/123456789'])('never automatically starts a player during HTML capture: %s', async (url) => {
    (window as unknown as { __PRERENDER_CAPTURE__?: boolean }).__PRERENDER_CAPTURE__ = true;
    const idle = vi.fn((callback: () => void) => { callback(); return 1; });
    vi.stubGlobal('requestIdleCallback', idle);
    const { container } = render(<ProductVideo url={url} autoPlay />);
    fireEvent(window, new Event('load'));
    expect(idle).not.toHaveBeenCalled();
    expect(container.querySelector('iframe')).toBeNull();
    expect(container.querySelector('[data-product-video-poster]')?.hasAttribute('hidden')).toBe(false);
    vi.unstubAllGlobals();
  });

  it('preloads the exact poster URL and cleans it up on unmount', () => {
    const { container, unmount } = render(<ProductVideo url="https://youtu.be/abcdefghijk" autoPlay />);
    const preload = document.querySelector<HTMLLinkElement>('link[data-product-media-preload]');
    expect(preload?.href).toBe('https://i.ytimg.com/vi/abcdefghijk/hqdefault.jpg');
    expect(preload?.href).toBe(container.querySelector('img')?.src);
    unmount();
    expect(document.querySelector('link[data-product-media-preload]')).toBeNull();
  });
  it.each([
    ['https://youtu.be/abcdefghijk', 'mute'],
    ['https://vimeo.com/123456789', 'muted'],
  ])('requests playback with sound for %s only after a tap', (url, parameter) => {
    vi.useFakeTimers();
    const idle = vi.fn((callback: () => void) => { callback(); return 1; });
    vi.stubGlobal('requestIdleCallback', idle);
    const { container } = render(<ProductVideo url={url} autoPlay />);
    fireEvent(window, new Event('load'));
    vi.advanceTimersByTime(60000);
    expect(idle).not.toHaveBeenCalled();
    expect(container.querySelector('iframe')).toBeNull();
    fireEvent.click(screen.getByRole('button', { name: 'Play video' }));
    const iframe = container.querySelector('iframe');
    const source = new URL(iframe?.src || 'https://invalid.test');
    expect(source.searchParams.get('autoplay')).toBe('1');
    expect(source.searchParams.get(parameter)).toBe('0');
  });

  it('starts playback on tap even without the autoplay prop and resets for another video', () => {
    const { container, rerender } = render(<ProductVideo url="https://youtu.be/abcdefghijk" />);
    fireEvent.click(screen.getByRole('button', { name: 'Play video' }));
    expect(new URL(container.querySelector('iframe')?.src || 'https://invalid.test').searchParams.get('autoplay')).toBe('1');
    rerender(<ProductVideo url="https://vimeo.com/123456789" />);
    expect(container.querySelector('iframe')).toBeNull();
    fireEvent.click(screen.getByRole('button', { name: 'Play video' }));
    expect(container.querySelector('iframe')?.src).toContain('player.vimeo.com');
    rerender(<ProductVideo url="https://youtu.be/abcdefghijk" />);
    expect(container.querySelector('iframe')).toBeNull();
  });

  it('does not load the embed player before the page is ready, but a tap loads it', () => {
    Object.defineProperty(document, 'readyState', { configurable: true, get: () => 'loading' });
    const { container } = render(<ProductVideo url="https://youtu.be/abcdefghijk" autoPlay />);
    expect(container.querySelector('iframe')).toBeNull();
    fireEvent.click(screen.getByRole('button', { name: 'Play video' }));
    expect(container.querySelector('iframe')).toBeTruthy();
    expect(new URL(container.querySelector('iframe')?.src || 'https://invalid.test').hostname).toBe('www.youtube-nocookie.com');
    delete (document as unknown as { readyState?: string }).readyState;
  });

  it('leaves sound enabled and waits for manual play when autoplay is blocked', async () => {
    const play = vi.spyOn(HTMLMediaElement.prototype, 'play')
      .mockRejectedValueOnce(new DOMException('Blocked', 'NotAllowedError'))
      .mockImplementationOnce(function (this: HTMLMediaElement) {
        this.dispatchEvent(new Event('play'));
        return Promise.resolve();
      });
    const { container } = render(<ProductVideo url="https://example.test/product.mp4" autoPlay />);
    const video = container.querySelector('video');
    await waitFor(() => expect(play).toHaveBeenCalledTimes(1));
    expect(video?.muted).toBe(false);
    expect(video?.defaultMuted).toBe(false);
    fireEvent.click(screen.getByRole('button', { name: 'শব্দসহ ভিডিও চালান' }));
    await waitFor(() => expect(screen.getByRole('button', { name: 'Pause video' })).toBeTruthy());
    expect(play).toHaveBeenCalledTimes(2);
    expect(video?.muted).toBe(false);
  });

  it('resets sound and attempts autoplay for a new direct video', async () => {
    const play = vi.spyOn(HTMLMediaElement.prototype, 'play').mockResolvedValue();
    const { container, rerender } = render(<ProductVideo url="https://example.test/first.mp4" autoPlay />);
    fireEvent.click(screen.getByRole('button', { name: 'Mute video' }));
    expect(container.querySelector('video')?.muted).toBe(true);
    rerender(<ProductVideo url="https://example.test/second.mp4" autoPlay />);
    await waitFor(() => expect(play).toHaveBeenCalledTimes(2));
    expect(container.querySelector('video')?.muted).toBe(false);
  });
});