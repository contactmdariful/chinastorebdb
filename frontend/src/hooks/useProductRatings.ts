import { useQuery } from '@tanstack/react-query';
import { supabase } from '@/integrations/supabase/client';
import { useMemo } from 'react';

export interface ProductRating {
  averageRating: number;
  reviewCount: number;
}

const EMPTY_RATING: ProductRating = { averageRating: 0, reviewCount: 0 };

/**
 * Fetches ALL approved review ratings in a single query
 * and returns a lookup map by product_id.
 */
export const useProductRatings = () => {
  const { data: rawReviews, isLoading } = useQuery({
    queryKey: ['all-product-ratings'],
    queryFn: async () => {
      const { data, error } = await supabase
        .from('product_reviews')
        .select('product_id, rating')
        .eq('is_approved', true);

      if (error) throw error;
      return data || [];
    },
    staleTime: 60_000, // 1 min cache for ratings
  });

  const ratingsMap = useMemo(() => {
    const map = new Map<string, ProductRating>();
    if (!rawReviews) return map;

    // Group by product_id
    const grouped = new Map<string, number[]>();
    for (const r of rawReviews) {
      const arr = grouped.get(r.product_id);
      if (arr) arr.push(r.rating);
      else grouped.set(r.product_id, [r.rating]);
    }

    for (const [productId, ratings] of grouped) {
      const total = ratings.reduce((sum, r) => sum + r, 0);
      map.set(productId, {
        averageRating: Math.round((total / ratings.length) * 10) / 10,
        reviewCount: ratings.length,
      });
    }

    return map;
  }, [rawReviews]);

  const getRating = (productId: string): ProductRating => {
    return ratingsMap.get(productId) || EMPTY_RATING;
  };

  return { getRating, ratingsMap, isLoading };
};
