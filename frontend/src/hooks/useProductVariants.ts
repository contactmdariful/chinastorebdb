import { useQuery, useMutation, useQueryClient } from '@tanstack/react-query';
import { supabase } from '@/integrations/supabase/client';
import { Size } from './useSizes';
import { Color } from './useColors';

export interface ProductVariant {
  id: string;
  product_id: string;
  size_id: string | null;
  color_id: string | null;
  stock: number;
  sku_suffix: string | null;
  image_url: string | null;
  price?: number | null;
  compare_price?: number | null;
  weight_g?: number | null;
  created_at: string;
  // Joined data
  size?: Size;
  color?: Color;
}

export interface ProductVariantWithDetails extends ProductVariant {
  size: Size | null;
  color: Color | null;
  image_url: string | null;
}

export const useProductVariants = (productId: string) => {
  return useQuery({
    queryKey: ['product-variants', productId],
    queryFn: async () => {
      const { data, error } = await supabase
        .from('product_variants')
        .select(`
          *,
          size:sizes(*),
          color:colors(*)
        `)
        .eq('product_id', productId);
      if (error) throw error;
      return data as ProductVariantWithDetails[];
    },
    enabled: !!productId,
  });
};

export const useSaveProductVariants = () => {
  const queryClient = useQueryClient();

  return useMutation({
    mutationFn: async ({ 
      productId, 
      variants 
    }: { 
      productId: string; 
      variants: Array<{ size_id: string | null; color_id: string | null; stock: number; image_url?: string | null; price?: number | null; compare_price?: number | null; weight_g?: number | null }> 
    }) => {
      // Delete existing variants
      const { error: deleteError } = await supabase
        .from('product_variants')
        .delete()
        .eq('product_id', productId);
      if (deleteError) throw deleteError;

      // Insert new variants (including zero-stock for inventory tracking)
      if (variants.length > 0) {
        const { error: insertError } = await supabase
          .from('product_variants')
          .insert(
            variants.map(v => ({
              product_id: productId,
              size_id: v.size_id,
              color_id: v.color_id,
              stock: v.stock,
              image_url: v.image_url || null,
              price: v.price ?? null,
              compare_price: v.compare_price ?? null,
              weight_g: v.weight_g ?? null,
            }))
          );
        if (insertError) throw insertError;
      }
    },
    onSuccess: (_, { productId }) => {
      queryClient.invalidateQueries({ queryKey: ['product-variants', productId] });
      queryClient.invalidateQueries({ queryKey: ['products'] });
    },
  });
};

// Get stock for a specific size-color combination
export const getVariantStock = (
  variants: ProductVariantWithDetails[],
  sizeName: string | null,
  colorName: string | null
): number => {
  const variant = variants.find(v => {
    const sizeMatch = sizeName === null 
      ? v.size_id === null 
      : v.size?.name === sizeName;
    const colorMatch = colorName === null 
      ? v.color_id === null 
      : v.color?.name === colorName;
    return sizeMatch && colorMatch;
  });
  return variant?.stock || 0;
};
