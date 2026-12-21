import { getOptimizedImageUrl } from '@/lib/imageUtils';

/**
 * Small resized image for admin lists and pickers. The admin product list used
 * to download every original upload (up to ~1250 px PNG/JPEG) for an 80 px
 * thumbnail; Supabase's render endpoint returns a few-KB WebP instead.
 */
export const adminThumbUrl = (url: string | null | undefined, px = 96): string =>
  getOptimizedImageUrl(url, Math.round(px * 2), 70);
