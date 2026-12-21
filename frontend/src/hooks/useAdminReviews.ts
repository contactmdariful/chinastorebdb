import { useQuery, useMutation, useQueryClient } from '@tanstack/react-query';
import { supabase } from '@/integrations/supabase/client';
import { ProductReview, PUBLIC_REVIEW_COLUMNS } from './useProductReviews';

interface ReviewWithProduct extends ProductReview {
  products?: {
    name_en: string;
    slug: string;
  };
}

export const useAdminReviews = (filter: 'all' | 'pending' | 'approved' = 'all') => {
  return useQuery({
    queryKey: ['admin-reviews', filter],
    queryFn: async () => {
      let query = supabase
        .from('product_reviews')
        .select(`
          ${PUBLIC_REVIEW_COLUMNS},
          products (
            name_en,
            slug
          )
        `)
        .order('created_at', { ascending: false });

      if (filter === 'pending') {
        query = query.eq('is_approved', false);
      } else if (filter === 'approved') {
        query = query.eq('is_approved', true);
      }

      const { data, error } = await query;
      if (error) throw error;
      const reviews = (data ?? []) as unknown as ReviewWithProduct[];
      const phones = await fetchReviewPhones();
      return reviews.map((r) => ({ ...r, customer_phone: phones.get(r.id) ?? null }));
    },
  });
};

export const useApproveReview = () => {
  const queryClient = useQueryClient();

  return useMutation({
    mutationFn: async ({ reviewId, approve }: { reviewId: string; approve: boolean }) => {
      const { error } = await supabase
        .from('product_reviews')
        .update({ is_approved: approve })
        .eq('id', reviewId);
      if (error) throw error;
    },
    onMutate: async ({ reviewId, approve }) => {
      await queryClient.cancelQueries({ queryKey: ['admin-reviews'] });
      await queryClient.cancelQueries({ queryKey: ['admin-reviews-stats'] });
      const previous = queryClient.getQueriesData<ReviewWithProduct[]>({ queryKey: ['admin-reviews'] });
      const previousStats = queryClient.getQueryData<{ total: number; approved: number; pending: number }>(['admin-reviews-stats']);

      queryClient.setQueriesData<ReviewWithProduct[]>({ queryKey: ['admin-reviews'] }, (old) => {
        if (!old) return old;
        // For filter='all', just flip flag. For pending/approved lists, remove the row (it no longer matches).
        return old
          .map((r) => (r.id === reviewId ? { ...r, is_approved: approve } : r));
      });
      // Remove from filtered lists that no longer match
      queryClient.setQueryData<ReviewWithProduct[]>(['admin-reviews', 'pending'], (old) =>
        old ? old.filter((r) => !(r.id === reviewId && approve)) : old
      );
      queryClient.setQueryData<ReviewWithProduct[]>(['admin-reviews', 'approved'], (old) =>
        old ? old.filter((r) => !(r.id === reviewId && !approve)) : old
      );

      if (previousStats) {
        const delta = approve ? 1 : -1;
        queryClient.setQueryData(['admin-reviews-stats'], {
          total: previousStats.total,
          approved: previousStats.approved + delta,
          pending: previousStats.pending - delta,
        });
      }

      return { previous, previousStats };
    },
    onError: (_e, _v, ctx) => {
      ctx?.previous?.forEach(([key, data]) => queryClient.setQueryData(key, data));
      if (ctx?.previousStats) queryClient.setQueryData(['admin-reviews-stats'], ctx.previousStats);
    },
    onSettled: () => {
      queryClient.invalidateQueries({ queryKey: ['admin-reviews'] });
      queryClient.invalidateQueries({ queryKey: ['admin-reviews-stats'] });
    },
  });
};

export const useDeleteReview = () => {
  const queryClient = useQueryClient();

  return useMutation({
    mutationFn: async (reviewId: string) => {
      const { error } = await supabase
        .from('product_reviews')
        .delete()
        .eq('id', reviewId);
      if (error) throw error;
    },
    onMutate: async (reviewId) => {
      await queryClient.cancelQueries({ queryKey: ['admin-reviews'] });
      await queryClient.cancelQueries({ queryKey: ['admin-reviews-stats'] });
      const previous = queryClient.getQueriesData<ReviewWithProduct[]>({ queryKey: ['admin-reviews'] });
      const previousStats = queryClient.getQueryData<{ total: number; approved: number; pending: number }>(['admin-reviews-stats']);

      let removed: ReviewWithProduct | undefined;
      queryClient.setQueriesData<ReviewWithProduct[]>({ queryKey: ['admin-reviews'] }, (old) => {
        if (!old) return old;
        const found = old.find((r) => r.id === reviewId);
        if (found) removed = found;
        return old.filter((r) => r.id !== reviewId);
      });

      if (previousStats && removed) {
        queryClient.setQueryData(['admin-reviews-stats'], {
          total: previousStats.total - 1,
          approved: previousStats.approved - (removed.is_approved ? 1 : 0),
          pending: previousStats.pending - (removed.is_approved ? 0 : 1),
        });
      }

      return { previous, previousStats };
    },
    onError: (_e, _v, ctx) => {
      ctx?.previous?.forEach(([key, data]) => queryClient.setQueryData(key, data));
      if (ctx?.previousStats) queryClient.setQueryData(['admin-reviews-stats'], ctx.previousStats);
    },
    onSettled: () => {
      queryClient.invalidateQueries({ queryKey: ['admin-reviews'] });
      queryClient.invalidateQueries({ queryKey: ['admin-reviews-stats'] });
    },
  });
};

export const useReviewsStats = () => {
  return useQuery({
    queryKey: ['admin-reviews-stats'],
    queryFn: async () => {
      const { data, error } = await supabase
        .from('product_reviews')
        .select('is_approved');

      if (error) throw error;

      const total = data.length;
      const approved = data.filter(r => r.is_approved).length;
      const pending = total - approved;

      return { total, approved, pending };
    },
  });
};

/** Staff-only reviewer phone numbers, served by a role-checked database function. */
async function fetchReviewPhones(): Promise<Map<string, string>> {
  const map = new Map<string, string>();
  const { data, error } = await supabase.rpc('admin_list_review_phones' as never);
  if (!error && Array.isArray(data)) {
    for (const row of data as { id: string; customer_phone: string | null }[]) {
      if (row.customer_phone) map.set(row.id, row.customer_phone);
    }
    return map;
  }
  // Fallback while the database function is not yet installed.
  const { data: legacy } = await supabase.from('product_reviews').select('id, customer_phone');
  for (const row of (legacy ?? []) as { id: string; customer_phone: string | null }[]) {
    if (row.customer_phone) map.set(row.id, row.customer_phone);
  }
  return map;
}
