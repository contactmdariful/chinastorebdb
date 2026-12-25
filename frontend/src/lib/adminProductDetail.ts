import { isUuid } from '@/lib/adminPaths';
import { normalizeTiers } from '@/lib/quantityTiers';
import { supabase } from '@/integrations/supabase/client';
import { withProductCosts } from '@/lib/productCosts';
import type { ProductWithDetails } from '@/types/database';

/**
 * Full product for the admin edit page (all relations + staff-only cost).
 * Explicit columns: cost_price is staff-only and comes from staff_product_costs().
 */
export const adminProductDetailQuery = (id: string) => ({
  queryKey: ['admin-product-detail', id] as const,
  staleTime: 30_000,
  queryFn: async (): Promise<ProductWithDetails> => {
    const { data: row, error } = await supabase.from('products').select(`id, name_en, slug, description_en, description_html, short_description, price, compare_price, sku, video_url, is_active, is_featured, free_shipping, brand_id, created_at, updated_at,
        offer_ends_at, warranty_text, warranty_terms, faqs, highlights, quantity_tiers, cross_sell_ids, product_images(*), product_variants(*, size:sizes(*), color:colors(*)), product_categories(categories(*)), product_specifications(*)`).eq(isUuid(id) ? 'id' : 'slug', id).single();
    if (error) throw error;
    const [data] = await withProductCosts([row]);
    return {
      ...data,
      faqs: (Array.isArray(data.faqs) ? data.faqs : []) as { q: string; a: string }[],
      // Everything the form edits must be loaded here, or saving would blank it.
      highlights: (Array.isArray(data.highlights) ? data.highlights : []).filter((h): h is string => typeof h === 'string'),
      quantity_tiers: normalizeTiers(data.quantity_tiers),
      cross_sell_ids: (Array.isArray(data.cross_sell_ids) ? data.cross_sell_ids : []).filter((x): x is string => typeof x === 'string'),
      images: data.product_images.sort((a, b) => a.sort_order - b.sort_order),
      variants: data.product_variants,
      categories: data.product_categories.map((r) => r.categories).filter(Boolean),
      specifications: data.product_specifications,
    } as ProductWithDetails;
  },
});

/** /admin/products/shoe-rack/edit (the slug; an id still works). */
export const productEditPath = (slugOrId: string) => `/admin/products/${encodeURIComponent(slugOrId)}/edit`;
export const PRODUCT_NEW_PATH = '/admin/products/new';
