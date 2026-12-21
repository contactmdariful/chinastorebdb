import { useQuery, useMutation, useQueryClient } from '@tanstack/react-query';
import { supabase } from '@/integrations/supabase/client';

export interface Size {
  id: string;
  name: string;
  sort_order: number;
  is_active: boolean;
  created_at: string;
}

const sortSizes = (list: Size[]) =>
  [...list].sort((a, b) => a.sort_order - b.sort_order);

export const useSizes = () => {
  return useQuery({
    queryKey: ['sizes'],
    queryFn: async () => {
      const { data, error } = await supabase.from('sizes').select('*').order('sort_order');
      if (error) throw error;
      return data as Size[];
    },
  });
};

export const useActiveSizes = () => {
  return useQuery({
    queryKey: ['sizes', 'active'],
    queryFn: async () => {
      const { data, error } = await supabase
        .from('sizes')
        .select('*')
        .eq('is_active', true)
        .order('sort_order');
      if (error) throw error;
      return data as Size[];
    },
  });
};

export const useCreateSize = () => {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: async (size: Omit<Size, 'id' | 'created_at'>) => {
      const { data, error } = await supabase.from('sizes').insert(size).select().single();
      if (error) throw error;
      return data as Size;
    },
    onMutate: async (size) => {
      await queryClient.cancelQueries({ queryKey: ['sizes'] });
      const previous = queryClient.getQueriesData<Size[]>({ queryKey: ['sizes'] });
      const optimistic: Size = {
        id: `optimistic-${Date.now()}`,
        created_at: new Date().toISOString(),
        ...size,
      } as Size;
      queryClient.setQueryData<Size[]>(['sizes'], (old) =>
        old ? sortSizes([...old, optimistic]) : old
      );
      if (size.is_active) {
        queryClient.setQueryData<Size[]>(['sizes', 'active'], (old) =>
          old ? sortSizes([...old, optimistic]) : old
        );
      }
      return { previous };
    },
    onError: (_e, _v, ctx) => {
      ctx?.previous.forEach(([key, data]) => queryClient.setQueryData(key, data));
    },
    onSettled: () => queryClient.invalidateQueries({ queryKey: ['sizes'] }),
  });
};

export const useUpdateSize = () => {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: async ({ id, ...updates }: Partial<Size> & { id: string }) => {
      const { data, error } = await supabase
        .from('sizes')
        .update(updates)
        .eq('id', id)
        .select()
        .single();
      if (error) throw error;
      return data as Size;
    },
    onMutate: async ({ id, ...updates }) => {
      await queryClient.cancelQueries({ queryKey: ['sizes'] });
      const previous = queryClient.getQueriesData<Size[]>({ queryKey: ['sizes'] });
      queryClient.setQueriesData<Size[]>({ queryKey: ['sizes'] }, (old) =>
        old
          ? sortSizes(old.map((s) => (s.id === id ? ({ ...s, ...updates } as Size) : s)))
          : old
      );
      return { previous };
    },
    onError: (_e, _v, ctx) => {
      ctx?.previous.forEach(([key, data]) => queryClient.setQueryData(key, data));
    },
    onSettled: () => queryClient.invalidateQueries({ queryKey: ['sizes'] }),
  });
};

export const useDeleteSize = () => {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: async (id: string) => {
      const { error } = await supabase.from('sizes').delete().eq('id', id);
      if (error) throw error;
    },
    onMutate: async (id) => {
      await queryClient.cancelQueries({ queryKey: ['sizes'] });
      const previous = queryClient.getQueriesData<Size[]>({ queryKey: ['sizes'] });
      queryClient.setQueriesData<Size[]>({ queryKey: ['sizes'] }, (old) =>
        old ? old.filter((s) => s.id !== id) : old
      );
      return { previous };
    },
    onError: (_e, _v, ctx) => {
      ctx?.previous.forEach(([key, data]) => queryClient.setQueryData(key, data));
    },
    onSettled: () => queryClient.invalidateQueries({ queryKey: ['sizes'] }),
  });
};
