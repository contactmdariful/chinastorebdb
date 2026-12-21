/**
 * Optimized image helpers for storage images (served by the Laravel backend at the same paths).
 *
 * IMPORTANT (measured 2026-09): appending `?width=&quality=` to a
 * `/storage/v1/object/public/...` URL is a NO-OP — the object endpoint ignores
 * transform params and returns the full-resolution original (verified: same
 * byte count with and without params). Transformations only run on the
 * `/storage/v1/render/image/public/...` endpoint, which additionally performs
 * content negotiation and returns WebP to browsers that advertise it.
 *
 * Measured on a production banner (branding/banners/*.jpg):
 *   object endpoint (original) ....... 25,507 B image/jpeg, cache-control: no-cache
 *   render/image width=1200&q=80 ..... 23,854 B image/webp, cache-control: max-age=3600
 *   render/image width=480&q=75 .....   9,488 B image/webp  (-63%)
 */

const OBJECT_PATH = '/storage/v1/object/public/';
const RENDER_PATH = '/storage/v1/render/image/public/';

// Any storage-object URL: the Laravel backend (and Supabase) both serve the render endpoint.
const isSupabaseStorageObject = (url: string) => url.includes(OBJECT_PATH);

export const getOptimizedImageUrl = (
  url: string | undefined | null,
  width: number = 400,
  quality: number = 75
): string => {
  if (!url) return '';
  if (url.includes('images.unsplash.com')) {
    const u = url.split('?')[0];
    return `${u}?w=${width}&h=${width}&fit=crop&auto=format&q=${quality}`;
  }
  if (!isSupabaseStorageObject(url)) return url;

  const base = url.split('?')[0].replace(OBJECT_PATH, RENDER_PATH);
  return `${base}?width=${width}&quality=${quality}&resize=contain`;
};

/**
 * Generate srcSet for responsive images from Supabase storage.
 */
export const getImageSrcSet = (
  url: string | undefined | null,
  widths: number[] = [200, 400, 800],
  quality: number = 75
): string => {
  if (!url) return '';
  if (!isSupabaseStorageObject(url)) return '';

  return widths
    .map((w) => `${getOptimizedImageUrl(url, w, quality)} ${w}w`)
    .join(', ');
};
