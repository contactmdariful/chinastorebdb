import { useQuery } from '@tanstack/react-query';
import { supabase } from '@/integrations/supabase/client';

export const useProductRating = (productId: string) => {
  return useQuery({
    queryKey: ['product-rating', productId],
    queryFn: async () => {
      const { data, error } = await supabase
        .from('product_reviews')
        .select('rating')
        .eq('product_id', productId)
        .eq('is_approved', true);

      if (error) throw error;

      if (!data || data.length === 0) {
        return { averageRating: 0, reviewCount: 0 };
      }

      const total = data.reduce((sum, r) => sum + r.rating, 0);
      const averageRating = Math.round((total / data.length) * 10) / 10;

      return { averageRating, reviewCount: data.length };
    },
    enabled: !!productId,
    staleTime: 5 * 60 * 1000, // Cache for 5 minutes
  });
};
