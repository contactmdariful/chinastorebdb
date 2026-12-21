import { useQuery, useMutation, useQueryClient } from '@tanstack/react-query';
import { supabase } from '@/integrations/supabase/client';

export interface ProductSpec {
  id?: string;
  product_id?: string;
  spec_key: string;
  spec_value: string;
  sort_order: number;
}

export const useProductSpecifications = (productId: string) => {
  return useQuery({
    queryKey: ['product-specifications', productId],
    queryFn: async () => {
      const { data, error } = await supabase
        .from('product_specifications')
        .select('*')
        .eq('product_id', productId)
        .order('sort_order');
      if (error) throw error;
      return data as ProductSpec[];
    },
    enabled: !!productId,
  });
};

export const useSaveProductSpecifications = () => {
  const queryClient = useQueryClient();

  return useMutation({
    mutationFn: async ({
      productId,
      specs,
    }: {
      productId: string;
      specs: Array<{ spec_key: string; spec_value: string; sort_order: number }>;
    }) => {
      // Delete existing specs
      const { error: deleteError } = await supabase
        .from('product_specifications')
        .delete()
        .eq('product_id', productId);
      if (deleteError) throw deleteError;

      // Insert new specs
      if (specs.length > 0) {
        const { error: insertError } = await supabase
          .from('product_specifications')
          .insert(
            specs.map((s) => ({
              product_id: productId,
              spec_key: s.spec_key,
              spec_value: s.spec_value,
              sort_order: s.sort_order,
            }))
          );
        if (insertError) throw insertError;
      }
    },
    onSuccess: (_, { productId }) => {
      queryClient.invalidateQueries({ queryKey: ['product-specifications', productId] });
      queryClient.invalidateQueries({ queryKey: ['products'] });
      queryClient.invalidateQueries({ queryKey: ['product'] });
    },
  });
};
