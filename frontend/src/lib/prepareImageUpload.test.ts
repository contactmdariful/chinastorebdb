import { afterEach, describe, expect, it, vi } from 'vitest';
import { imageUploadDimensions, prepareImageUpload } from './prepareImageUpload';

afterEach(() => {
  vi.restoreAllMocks();
  vi.unstubAllGlobals();
});

describe('future image upload limits', () => {
  it('limits a landscape image to a 1600px longest side', () => {
    expect(imageUploadDimensions(4000, 2000)).toEqual({ width: 1600, height: 800 });
  });

  it('limits a portrait image to a 1600px longest side', () => {
    expect(imageUploadDimensions(1000, 3000)).toEqual({ width: 533, height: 1600 });
  });

  it('does not enlarge smaller images, including favicon dimensions', () => {
    expect(imageUploadDimensions(64, 64)).toEqual({ width: 64, height: 64 });
    expect(imageUploadDimensions(800, 600)).toEqual({ width: 800, height: 600 });
  });

  it('rejects unreadable dimensions', () => {
    expect(() => imageUploadDimensions(0, 200)).toThrow('Invalid image dimensions');
    expect(() => imageUploadDimensions(200, Number.NaN)).toThrow('Invalid image dimensions');
  });
});

function mockBrowserImage({ decodeFails = false, outputType = 'image/webp', emptyBlob = false } = {}) {
  const revoke = vi.fn();
  vi.stubGlobal('URL', { createObjectURL: vi.fn(() => 'blob:new-upload'), revokeObjectURL: revoke });
  vi.stubGlobal('Image', class {
    naturalWidth = 4000;
    naturalHeight = 2000;
    onload?: () => void;
    onerror?: () => void;
    set src(_url: string) {
      queueMicrotask(() => decodeFails ? this.onerror?.() : this.onload?.());
    }
  });
  const draw = vi.fn();
  vi.spyOn(HTMLCanvasElement.prototype, 'getContext').mockReturnValue({ drawImage: draw } as unknown as CanvasRenderingContext2D);
  const encode = vi.spyOn(HTMLCanvasElement.prototype, 'toBlob').mockImplementation(function (callback) {
    callback(emptyBlob ? null : new Blob(['compressed'], { type: outputType }));
  });
  return { draw, encode, revoke };
}

describe('browser WebP preparation', () => {
  it('encodes at quality 0.8 with WebP bytes, matching extension and MIME, and scaled dimensions', async () => {
    const { draw, encode, revoke } = mockBrowserImage();
    const original = new File(['original bytes'], 'new-product.PNG', { type: 'image/png', lastModified: 123 });
    const result = await prepareImageUpload(original);
    expect(result.name).toBe('new-product.webp');
    expect(result.type).toBe('image/webp');
    expect(result.lastModified).toBe(123);
    expect(result).not.toBe(original);
    expect(original.name).toBe('new-product.PNG');
    expect(draw).toHaveBeenCalledWith(expect.anything(), 0, 0, 1600, 800);
    expect(encode).toHaveBeenCalledWith(expect.any(Function), 'image/webp', 0.8);
    expect(revoke).toHaveBeenCalledWith('blob:new-upload');
  });

  it('keeps a GIF as it is when animation is wanted, so it still moves', async () => {
    const { draw } = mockBrowserImage();
    const gif = new File(['GIF89a'], 'move.gif', { type: 'image/gif' });
    expect(await prepareImageUpload(gif, { keepAnimation: true })).toBe(gif);
    expect(draw).not.toHaveBeenCalled();
    expect((await prepareImageUpload(gif)).type).toBe('image/webp');
  });

  it('rejects undecodable files instead of uploading uncompressed originals', async () => {
    const { encode, revoke } = mockBrowserImage({ decodeFails: true });
    await expect(prepareImageUpload(new File(['broken'], 'broken.png', { type: 'image/png' }))).rejects.toThrow('Unable to read image');
    expect(encode).not.toHaveBeenCalled();
    expect(revoke).toHaveBeenCalledWith('blob:new-upload');
  });

  it('rejects browsers silently falling back to PNG', async () => {
    const { revoke } = mockBrowserImage({ outputType: 'image/png' });
    await expect(prepareImageUpload(new File(['input'], 'logo.png', { type: 'image/png' }))).rejects.toThrow('WebP conversion failed');
    expect(revoke).toHaveBeenCalledOnce();
  });

  it('rejects failed encodes without returning the original', async () => {
    const { revoke } = mockBrowserImage({ emptyBlob: true });
    await expect(prepareImageUpload(new File(['input'], 'banner.jpg', { type: 'image/jpeg' }))).rejects.toThrow('WebP conversion failed');
    expect(revoke).toHaveBeenCalledOnce();
  });

  it('rejects non-image uploads before allocating browser resources', async () => {
    const { encode, revoke } = mockBrowserImage();
    await expect(prepareImageUpload(new File(['text'], 'notes.txt', { type: 'text/plain' }))).rejects.toThrow('Please select an image file');
    expect(encode).not.toHaveBeenCalled();
    expect(revoke).not.toHaveBeenCalled();
  });
});