import { afterEach, describe, expect, it, vi } from 'vitest';
import { backendFetch } from './backend';
import { getOptimizedImageUrl } from '@/lib/imageUtils';

describe('backendFetch', () => {
  afterEach(() => vi.unstubAllGlobals());

  it('renames the empty-name multipart file field to "file" and keeps the other fields', async () => {
    const seen: RequestInit[] = [];
    vi.stubGlobal('fetch', vi.fn(async (_u: RequestInfo | URL, init?: RequestInit) => { seen.push(init!); return new Response('{}'); }));
    const form = new FormData();
    form.append('cacheControl', '3600');
    form.append('', new Blob(['x'], { type: 'image/webp' }), 'a.webp');
    await backendFetch('/storage/v1/object/b/a.webp', { method: 'POST', body: form, headers: { 'x-upsert': 'true' } });
    const sent = seen[0].body as FormData;
    expect(sent.has('')).toBe(false);
    expect(sent.get('cacheControl')).toBe('3600');
    expect((sent.get('file') as File).type).toBe('image/webp');
    expect(seen[0].headers).toEqual({ 'x-upsert': 'true' });
  });

  it('passes every other request through unchanged', async () => {
    const f = vi.fn(async () => new Response('{}'));
    vi.stubGlobal('fetch', f);
    const init = { method: 'POST', body: '{"a":1}' };
    await backendFetch('/rest/v1/orders', init);
    expect(f).toHaveBeenCalledWith('/rest/v1/orders', init);
  });
});

describe('image thumbnails on the self-hosted domain', () => {
  it('uses the render endpoint for storage objects on any host', () => {
    expect(getOptimizedImageUrl('https://chinastorebdb.com/storage/v1/object/public/product-images/a.webp', 400, 75))
      .toBe('https://chinastorebdb.com/storage/v1/render/image/public/product-images/a.webp?width=400&quality=75&resize=contain');
  });
  it('leaves other images alone', () => {
    expect(getOptimizedImageUrl('https://cdn.example.com/a.webp')).toBe('https://cdn.example.com/a.webp');
  });
});
