import { supabase } from '@/integrations/supabase/client';
import { normalizeTiers } from '@/lib/quantityTiers';
import type { ProductWithDetails } from '@/types/database';
import { publicCatalogCache, PUBLIC_CATALOG_STALE_MS } from '@/lib/publicCatalogCache';

// Mount and intent-prefetch must share both the selection and freshness.
// Revision invalidation still refreshes changed price/stock on the existing cadence.
export const PRODUCT_DETAIL_STALE_MS = PUBLIC_CATALOG_STALE_MS;

/** Columns of one product page (the server-rendered page asks Laravel for exactly these). */
export const PRODUCT_DETAIL_SELECT = `
        id, name_en, slug, description_en, description_html, short_description, price, compare_price,
        sku, video_url, is_active, is_featured, free_shipping, brand_id, created_at, updated_at,
        offer_ends_at, warranty_text, warranty_terms, faqs, highlights, quantity_tiers, cross_sell_ids,
        product_images (id, product_id, image_url, alt_text, sort_order, created_at),
        product_variants (id, product_id, size_id, color_id, stock, sku_suffix, image_url, price, compare_price, weight_g, created_at,
          size:sizes(id, name, sort_order, is_active, created_at),
          color:colors(id, name, hex_code, is_active, created_at)),
        product_categories (category_id, categories (id, name_en, slug, type, parent_id,
          image_url, is_active, sort_order, created_at, updated_at)),
        product_specifications (id, product_id, spec_key, spec_value, sort_order, created_at),
        brand:brands (id, name, slug)
      `;

// eslint-disable-next-line @typescript-eslint/no-explicit-any
type ProductRow = Record<string, any>;

/** REST row → the shape the product page uses. */
export function toProductWithDetails(data: ProductRow): ProductWithDetails {
  return {
    ...data,
    cost_price: null,
    faqs: (Array.isArray(data.faqs) ? data.faqs : []) as { q: string; a: string }[],
    quantity_tiers: normalizeTiers(data.quantity_tiers),
    cross_sell_ids: (Array.isArray(data.cross_sell_ids) ? data.cross_sell_ids : []).filter((id: unknown): id is string => typeof id === 'string'),
    highlights: (Array.isArray(data.highlights) ? data.highlights : []).filter((h: unknown): h is string => typeof h === 'string' && h.trim() !== ''),
    // The admin's order (first = main photo), whatever order the rows come back in.
    images: [...(data.product_images || [])].sort((x: { sort_order?: number | null }, y: { sort_order?: number | null }) => (x.sort_order ?? 0) - (y.sort_order ?? 0)),
    variants: data.product_variants || [],
    categories: (data.product_categories || []).map((pc: ProductRow) => pc.categories).filter(Boolean),
    specifications: data.product_specifications || [],
    brand: data.brand || null,
  } as ProductWithDetails;
}

export function productDetailQuery(slug: string) {
  return {
    queryKey: ['product', slug],
    ...publicCatalogCache,
    queryFn: async (): Promise<ProductWithDetails | null> => {
      const { data, error } = await supabase.from('products').select(PRODUCT_DETAIL_SELECT)
        .eq('slug', slug).eq('is_active', true).maybeSingle();
      if (error) throw error;
      if (!data) return null;
      return toProductWithDetails(data as ProductRow);
    },
  };
}
