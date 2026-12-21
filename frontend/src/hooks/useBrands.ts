import { useQuery, useMutation, useQueryClient } from '@tanstack/react-query';
import { supabase } from '@/integrations/supabase/client';

export interface Brand {
  id: string;
  name: string;
  slug: string;
  logo_url: string | null;
  is_active: boolean;
  sort_order: number;
  created_at: string;
}

const BRANDS_KEY = ['brands'] as const;
const ACTIVE_BRANDS_KEY = ['brands', 'active'] as const;

export const useBrands = () => {
  return useQuery({
    queryKey: BRANDS_KEY,
    queryFn: async () => {
      const { data, error } = await supabase
        .from('brands')
        .select('*')
        .order('sort_order')
        .order('name');
      if (error) throw error;
      return data as Brand[];
    },
    staleTime: 30 * 60_000,
    gcTime: 60 * 60_000,
  });
};

export const useActiveBrands = () => {
  return useQuery({
    queryKey: ACTIVE_BRANDS_KEY,
    queryFn: async () => {
      const { data, error } = await supabase
        .from('brands')
        .select('*')
        .eq('is_active', true)
        .order('sort_order')
        .order('name');
      if (error) throw error;
      return data as Brand[];
    },
    staleTime: 30 * 60_000,
    gcTime: 60 * 60_000,
  });
};

const sortBrands = (list: Brand[]) =>
  [...list].sort(
    (a, b) => a.sort_order - b.sort_order || a.name.localeCompare(b.name)
  );

export const useCreateBrand = () => {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: async (brand: Omit<Brand, 'id' | 'created_at'>) => {
      const { data, error } = await supabase
        .from('brands')
        .insert(brand)
        .select()
        .single();
      if (error) throw error;
      return data as Brand;
    },
    onMutate: async (brand) => {
      await queryClient.cancelQueries({ queryKey: ['brands'] });
      const previous = queryClient.getQueriesData<Brand[]>({ queryKey: ['brands'] });
      const optimistic: Brand = {
        id: `optimistic-${Date.now()}`,
        created_at: new Date().toISOString(),
        ...brand,
      } as Brand;
      queryClient.setQueryData<Brand[]>(BRANDS_KEY, (old) =>
        old ? sortBrands([...old, optimistic]) : old
      );
      if (brand.is_active) {
        queryClient.setQueryData<Brand[]>(ACTIVE_BRANDS_KEY, (old) =>
          old ? sortBrands([...old, optimistic]) : old
        );
      }
      return { previous };
    },
    onError: (_e, _v, ctx) => {
      ctx?.previous.forEach(([key, data]) => queryClient.setQueryData(key, data));
    },
    onSettled: () => {
      queryClient.invalidateQueries({ queryKey: ['brands'] });
    },
  });
};

export const useUpdateBrand = () => {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: async ({ id, ...updates }: Partial<Brand> & { id: string }) => {
      const { data, error } = await supabase
        .from('brands')
        .update(updates)
        .eq('id', id)
        .select()
        .single();
      if (error) throw error;
      return data as Brand;
    },
    onMutate: async ({ id, ...updates }) => {
      await queryClient.cancelQueries({ queryKey: ['brands'] });
      const previous = queryClient.getQueriesData<Brand[]>({ queryKey: ['brands'] });
      queryClient.setQueriesData<Brand[]>({ queryKey: ['brands'] }, (old) =>
        old
          ? sortBrands(
              old.map((b) => (b.id === id ? { ...b, ...updates } as Brand : b))
            )
          : old
      );
      return { previous };
    },
    onError: (_e, _v, ctx) => {
      ctx?.previous.forEach(([key, data]) => queryClient.setQueryData(key, data));
    },
    onSettled: () => {
      queryClient.invalidateQueries({ queryKey: ['brands'] });
    },
  });
};

export const useDeleteBrand = () => {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: async (id: string) => {
      const { error } = await supabase.from('brands').delete().eq('id', id);
      if (error) throw error;
    },
    onMutate: async (id) => {
      await queryClient.cancelQueries({ queryKey: ['brands'] });
      const previous = queryClient.getQueriesData<Brand[]>({ queryKey: ['brands'] });
      queryClient.setQueriesData<Brand[]>({ queryKey: ['brands'] }, (old) =>
        old ? old.filter((b) => b.id !== id) : old
      );
      return { previous };
    },
    onError: (_e, _v, ctx) => {
      ctx?.previous.forEach(([key, data]) => queryClient.setQueryData(key, data));
    },
    onSettled: () => {
      queryClient.invalidateQueries({ queryKey: ['brands'] });
    },
  });
};
