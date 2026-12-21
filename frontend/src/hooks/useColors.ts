import { useQuery, useMutation, useQueryClient } from '@tanstack/react-query';
import { supabase } from '@/integrations/supabase/client';

export interface Color {
  id: string;
  name: string;
  hex_code: string;
  is_active: boolean;
  created_at: string;
}

const sortColors = (list: Color[]) =>
  [...list].sort((a, b) => a.name.localeCompare(b.name));

export const useColors = () => {
  return useQuery({
    queryKey: ['colors'],
    queryFn: async () => {
      const { data, error } = await supabase.from('colors').select('*').order('name');
      if (error) throw error;
      return data as Color[];
    },
  });
};

export const useActiveColors = () => {
  return useQuery({
    queryKey: ['colors', 'active'],
    queryFn: async () => {
      const { data, error } = await supabase
        .from('colors')
        .select('*')
        .eq('is_active', true)
        .order('name');
      if (error) throw error;
      return data as Color[];
    },
  });
};

export const useCreateColor = () => {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: async (color: Omit<Color, 'id' | 'created_at'>) => {
      const { data, error } = await supabase.from('colors').insert(color).select().single();
      if (error) throw error;
      return data as Color;
    },
    onMutate: async (color) => {
      await queryClient.cancelQueries({ queryKey: ['colors'] });
      const previous = queryClient.getQueriesData<Color[]>({ queryKey: ['colors'] });
      const optimistic: Color = {
        id: `optimistic-${Date.now()}`,
        created_at: new Date().toISOString(),
        ...color,
      } as Color;
      queryClient.setQueryData<Color[]>(['colors'], (old) =>
        old ? sortColors([...old, optimistic]) : old
      );
      if (color.is_active) {
        queryClient.setQueryData<Color[]>(['colors', 'active'], (old) =>
          old ? sortColors([...old, optimistic]) : old
        );
      }
      return { previous };
    },
    onError: (_e, _v, ctx) => {
      ctx?.previous.forEach(([key, data]) => queryClient.setQueryData(key, data));
    },
    onSettled: () => queryClient.invalidateQueries({ queryKey: ['colors'] }),
  });
};

export const useUpdateColor = () => {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: async ({ id, ...updates }: Partial<Color> & { id: string }) => {
      const { data, error } = await supabase
        .from('colors')
        .update(updates)
        .eq('id', id)
        .select()
        .single();
      if (error) throw error;
      return data as Color;
    },
    onMutate: async ({ id, ...updates }) => {
      await queryClient.cancelQueries({ queryKey: ['colors'] });
      const previous = queryClient.getQueriesData<Color[]>({ queryKey: ['colors'] });
      queryClient.setQueriesData<Color[]>({ queryKey: ['colors'] }, (old) =>
        old
          ? sortColors(old.map((c) => (c.id === id ? ({ ...c, ...updates } as Color) : c)))
          : old
      );
      return { previous };
    },
    onError: (_e, _v, ctx) => {
      ctx?.previous.forEach(([key, data]) => queryClient.setQueryData(key, data));
    },
    onSettled: () => queryClient.invalidateQueries({ queryKey: ['colors'] }),
  });
};

export const useDeleteColor = () => {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: async (id: string) => {
      const { error } = await supabase.from('colors').delete().eq('id', id);
      if (error) throw error;
    },
    onMutate: async (id) => {
      await queryClient.cancelQueries({ queryKey: ['colors'] });
      const previous = queryClient.getQueriesData<Color[]>({ queryKey: ['colors'] });
      queryClient.setQueriesData<Color[]>({ queryKey: ['colors'] }, (old) =>
        old ? old.filter((c) => c.id !== id) : old
      );
      return { previous };
    },
    onError: (_e, _v, ctx) => {
      ctx?.previous.forEach(([key, data]) => queryClient.setQueryData(key, data));
    },
    onSettled: () => queryClient.invalidateQueries({ queryKey: ['colors'] }),
  });
};
