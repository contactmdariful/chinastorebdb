import { useQuery, useMutation, useQueryClient } from '@tanstack/react-query';
import { supabase } from '@/integrations/supabase/client';

export interface StaticPage {
  id: string;
  slug: string;
  title_en: string;
  content_en: string | null;
  meta_title_en: string | null;
  meta_description_en: string | null;
  is_published: boolean;
  created_at: string;
  updated_at: string;
}

const LIST_KEY = ['static-pages'] as const;
const sortPages = (l: StaticPage[]) =>
  [...l].sort((a, b) => a.title_en.localeCompare(b.title_en));

export const useStaticPages = () => {
  return useQuery({
    queryKey: LIST_KEY,
    queryFn: async () => {
      const { data, error } = await supabase
        .from('static_pages')
        .select('*')
        .order('title_en', { ascending: true });
      if (error) throw error;
      return data as StaticPage[];
    },
    staleTime: 30 * 60_000,
    gcTime: 60 * 60_000,
  });
};

export const useStaticPage = (slug: string) => {
  return useQuery({
    queryKey: ['static-page', slug],
    queryFn: async () => {
      const { data, error } = await supabase
        .from('static_pages')
        .select('*')
        .eq('slug', slug)
        .maybeSingle();
      if (error) throw error;
      return data as StaticPage | null;
    },
    enabled: !!slug,
    staleTime: 30 * 60_000,
    gcTime: 60 * 60_000,
  });
};


export const useCreateStaticPage = () => {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: async (page: Omit<StaticPage, 'id' | 'created_at' | 'updated_at'>) => {
      const { error } = await supabase.from('static_pages').insert([page]);
      if (error) throw error;
    },
    onMutate: async (page) => {
      await queryClient.cancelQueries({ queryKey: LIST_KEY });
      const previous = queryClient.getQueryData<StaticPage[]>(LIST_KEY);
      const now = new Date().toISOString();
      const optimistic: StaticPage = {
        id: `optimistic-${Date.now()}`,
        created_at: now,
        updated_at: now,
        ...page,
      } as StaticPage;
      queryClient.setQueryData<StaticPage[]>(LIST_KEY, (old) =>
        old ? sortPages([...old, optimistic]) : old
      );
      return { previous };
    },
    onError: (_e, _v, ctx) => {
      if (ctx?.previous) queryClient.setQueryData(LIST_KEY, ctx.previous);
    },
    onSettled: () => queryClient.invalidateQueries({ queryKey: LIST_KEY }),
  });
};

export const useUpdateStaticPage = () => {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: async ({ id, updates }: { id: string; updates: Partial<StaticPage> }) => {
      const { error } = await supabase
        .from('static_pages')
        .update(updates)
        .eq('id', id);
      if (error) throw error;
    },
    onMutate: async ({ id, updates }) => {
      await queryClient.cancelQueries({ queryKey: LIST_KEY });
      const previous = queryClient.getQueryData<StaticPage[]>(LIST_KEY);
      const previousBySlug = queryClient.getQueriesData<StaticPage | null>({ queryKey: ['static-page'] });
      queryClient.setQueryData<StaticPage[]>(LIST_KEY, (old) =>
        old
          ? sortPages(
              old.map((p) => (p.id === id ? ({ ...p, ...updates } as StaticPage) : p))
            )
          : old
      );
      queryClient.setQueriesData<StaticPage | null>({ queryKey: ['static-page'] }, (old) =>
        old && old.id === id ? ({ ...old, ...updates } as StaticPage) : old
      );
      return { previous, previousBySlug };
    },
    onError: (_e, _v, ctx) => {
      if (ctx?.previous) queryClient.setQueryData(LIST_KEY, ctx.previous);
      ctx?.previousBySlug?.forEach(([key, data]) => queryClient.setQueryData(key, data));
    },
    onSettled: (_d, _e, { id }) => {
      queryClient.invalidateQueries({ queryKey: LIST_KEY });
      queryClient.invalidateQueries({ queryKey: ['static-page'] });
      void id;
    },
  });
};

export const useDeleteStaticPage = () => {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: async (id: string) => {
      const { error } = await supabase.from('static_pages').delete().eq('id', id);
      if (error) throw error;
    },
    onMutate: async (id) => {
      await queryClient.cancelQueries({ queryKey: LIST_KEY });
      const previous = queryClient.getQueryData<StaticPage[]>(LIST_KEY);
      queryClient.setQueryData<StaticPage[]>(LIST_KEY, (old) =>
        old ? old.filter((p) => p.id !== id) : old
      );
      return { previous };
    },
    onError: (_e, _v, ctx) => {
      if (ctx?.previous) queryClient.setQueryData(LIST_KEY, ctx.previous);
    },
    onSettled: () => {
      queryClient.invalidateQueries({ queryKey: LIST_KEY });
      queryClient.invalidateQueries({ queryKey: ['static-page'] });
    },
  });
};
