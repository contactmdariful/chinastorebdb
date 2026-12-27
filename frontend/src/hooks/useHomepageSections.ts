import { useQuery, useMutation, useQueryClient } from '@tanstack/react-query';
import { supabase } from '@/integrations/supabase/client';
import { Json } from '@/integrations/supabase/types';
import { viaBoot } from '@/lib/storefrontBoot';

export interface HomepageSection {
  id: string;
  section_key: string;
  title_en: string | null;
  subtitle_en: string | null;
  is_visible: boolean;
  sort_order: number;
  settings: Json;
}

const SECTIONS_KEY = ['homepage-sections'] as const;

export const useHomepageSections = () => {
  return useQuery({
    queryKey: SECTIONS_KEY,
    queryFn: () => viaBoot('homepage_sections', async () => {
      const { data, error } = await supabase
        .from('homepage_sections')
        .select('id, section_key, title_en, subtitle_en, is_visible, sort_order, settings')
        .order('sort_order', { ascending: true });
      if (error) throw error;
      return data as HomepageSection[];
    }),
    staleTime: 30 * 60_000,
    gcTime: 60 * 60_000,
  });
};


export const useUpdateHomepageSection = () => {
  const queryClient = useQueryClient();

  return useMutation({
    mutationFn: async ({ id, updates }: { id: string; updates: Partial<HomepageSection> }) => {
      const { error } = await supabase
        .from('homepage_sections')
        .update(updates)
        .eq('id', id);
      if (error) throw error;
    },
    onMutate: async ({ id, updates }) => {
      await queryClient.cancelQueries({ queryKey: SECTIONS_KEY });
      const previous = queryClient.getQueryData<HomepageSection[]>(SECTIONS_KEY);
      queryClient.setQueryData<HomepageSection[]>(SECTIONS_KEY, (old) =>
        old ? old.map((s) => (s.id === id ? { ...s, ...updates } as HomepageSection : s)) : old
      );
      return { previous };
    },
    onError: (_e, _v, ctx) => {
      if (ctx?.previous) queryClient.setQueryData(SECTIONS_KEY, ctx.previous);
    },
    onSettled: () => queryClient.invalidateQueries({ queryKey: SECTIONS_KEY }),
  });
};

export const useReorderHomepageSections = () => {
  const queryClient = useQueryClient();

  return useMutation({
    mutationFn: async (sections: { id: string; sort_order: number }[]) => {
      const updates = sections.map(({ id, sort_order }) =>
        supabase.from('homepage_sections').update({ sort_order }).eq('id', id)
      );
      const results = await Promise.all(updates);
      const error = results.find((r) => r.error)?.error;
      if (error) throw error;
    },
    onMutate: async (sections) => {
      await queryClient.cancelQueries({ queryKey: SECTIONS_KEY });
      const previous = queryClient.getQueryData<HomepageSection[]>(SECTIONS_KEY);
      const orderMap = new Map(sections.map((s) => [s.id, s.sort_order]));
      queryClient.setQueryData<HomepageSection[]>(SECTIONS_KEY, (old) =>
        old
          ? [...old]
              .map((s) => (orderMap.has(s.id) ? { ...s, sort_order: orderMap.get(s.id)! } : s))
              .sort((a, b) => a.sort_order - b.sort_order)
          : old
      );
      return { previous };
    },
    onError: (_e, _v, ctx) => {
      if (ctx?.previous) queryClient.setQueryData(SECTIONS_KEY, ctx.previous);
    },
    onSettled: () => queryClient.invalidateQueries({ queryKey: SECTIONS_KEY }),
  });
};

/** A row an admin adds to the home page (Admin → Content → Homepage → "Add a row"): category products, banner row or text block. */
export const useCreateHomepageSection = () => {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: async (row: { title_en: string; subtitle_en: string | null; sort_order: number; settings: Json }) => {
      const kind = (row.settings && typeof row.settings === 'object' && !Array.isArray(row.settings) ? String((row.settings as { type?: string }).type || '') : '') || 'category_products';
      const section_key = `${kind}_${Date.now().toString(36)}`;
      const { error } = await supabase.from('homepage_sections').insert({ section_key, is_visible: true, ...row } as never);
      if (error) throw error;
    },
    onSettled: () => queryClient.invalidateQueries({ queryKey: SECTIONS_KEY }),
  });
};

export const useDeleteHomepageSection = () => {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: async (id: string) => {
      const { error } = await supabase.from('homepage_sections').delete().eq('id', id);
      if (error) throw error;
    },
    onSettled: () => queryClient.invalidateQueries({ queryKey: SECTIONS_KEY }),
  });
};

export function sectionCategorySlug(section: Pick<HomepageSection, 'settings'>): string | null {
  const s = section.settings;
  if (!s || typeof s !== 'object' || Array.isArray(s)) return null;
  return (s as { type?: string }).type === 'category_products' ? String((s as { category_slug?: string }).category_slug || '') || null : null;
}
