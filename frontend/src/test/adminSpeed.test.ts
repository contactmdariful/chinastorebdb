import { describe, expect, it } from 'vitest';
import { readFileSync } from 'node:fs';
import { adminThumbUrl } from '@/lib/adminThumb';

describe('admin speed', () => {
  it('admin thumbnails use the small render URL, not the original upload', () => {
    const url = 'https://zouuffgvmiekphfuoqay.supabase.co/storage/v1/object/public/product-images/a.png';
    expect(adminThumbUrl(url, 48)).toBe('https://zouuffgvmiekphfuoqay.supabase.co/storage/v1/render/image/public/product-images/a.png?width=96&quality=70&resize=contain');
    expect(adminThumbUrl(null)).toBe('');
  });

  it('service worker does not route JS/CSS or storage images (browser cache is faster)', () => {
    const config = readFileSync('vite.config.ts', 'utf8');
    expect(config).toMatch(/runtimeCaching:\s*\[\s*\]/);
    expect(config).not.toContain('zabely-versioned-assets');
    expect(config).not.toContain('supabase-storage');
  });

  it('assets stay immutable in the hosting headers', () => {
    expect(readFileSync('public/_headers', 'utf8')).toMatch(/\/assets\/\*\s+Cache-Control: public, max-age=31536000, immutable/);
  });
});
