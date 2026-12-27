import { useQuery } from '@tanstack/react-query';
import { supabase } from '@/integrations/supabase/client';
import { ProductWithDetails, Category } from '@/types/database';
import { publicCatalogCache } from '@/lib/publicCatalogCache';

export const useRelatedProducts = (currentProductId: string, categoryIds: string[], limit: number = 4) => {
  return useQuery({
    queryKey: ['related-products', currentProductId, categoryIds],
    queryFn: async (): Promise<ProductWithDetails[]> => {
      if (!categoryIds.length) return [];
      
      // Get products that share categories with the current product
      const { data: productCategoryData, error: pcError } = await supabase
        .from('product_categories')
        .select('product_id')
        .in('category_id', categoryIds)
        .neq('product_id', currentProductId);
      
      if (pcError) throw pcError;
      if (!productCategoryData?.length) return [];
      
      // Get unique product IDs
      const productIds = [...new Set(productCategoryData.map(pc => pc.product_id))];
      
      // Explicit column list, matching `useProducts` (the card grid shape).
      // The previous `*` selection shipped `description_en` (long HTML) and
      // `cost_price` (purchase price) for 8 products to render 4 below-fold
      // cards — the heaviest storefront query, for data no card renders.
      const { data: products, error } = await supabase
        .from('products')
        .select(`
          id, name_en, slug, price, compare_price, sku,
          video_url, is_active, is_featured, brand_id, created_at, updated_at,
          product_images (id, product_id, image_url, alt_text, sort_order),
          product_variants (
            id, product_id, size_id, color_id, stock, sku_suffix, image_url, price, compare_price, weight_g,
            size:sizes(id, name, sort_order),
            color:colors(id, name, hex_code)
          ),
          product_categories (
            category_id,
            categories (id, name_en, slug, type, parent_id)
          )
        `)
        .in('id', productIds)
        .eq('is_active', true)
        .limit(limit * 2);
      
      if (error) throw error;
      if (!products) return [];
      
      const transformedProducts: ProductWithDetails[] = products.map((product: any) => ({
        ...product,
        description_en: null,
        images: product.product_images || [],
        variants: product.product_variants || [],
        specifications: [],
        categories: (product.product_categories || [])
          .map((pc: any) => pc.categories as Category | null)
          .filter((c: Category | null): c is Category => c !== null),
      }));
      
      // Shuffle and limit results
      const shuffled = transformedProducts.sort(() => Math.random() - 0.5);
      return shuffled.slice(0, limit);
    },
    enabled: !!currentProductId && categoryIds.length > 0,
    ...publicCatalogCache,
  });
};
