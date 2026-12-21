import { useMutation, useQueryClient } from '@tanstack/react-query';
import { supabase } from '@/integrations/supabase/client';
import {
  useSiteSetting,
  SITE_SETTINGS_QUERY_KEY,
} from './useSiteSettingsAll';

export interface AnnouncementBarConfig {
  text: string;
  is_active: boolean;
  icon: string;
  scroll_speed?: number;
}

const DEFAULT: AnnouncementBarConfig = {
  text: '🚚 Free delivery on orders over ৳500',
  is_active: true,
  icon: 'truck',
  scroll_speed: 8,
};

/**
 * Derives the announcement bar config from the single shared site_settings
 * query. This removes 4 duplicate REST calls that were flagged in the cold-
 * start audit (docs/ROOT_CAUSE_PERFORMANCE_REPORT.md §7).
 */
export const useAnnouncementBar = () =>
  useSiteSetting<AnnouncementBarConfig>(
    'announcement_bar',
    DEFAULT,
    (raw) => raw as AnnouncementBarConfig,
  );

export const useUpdateAnnouncementBar = () => {
  const queryClient = useQueryClient();

  return useMutation({
    mutationFn: async (config: AnnouncementBarConfig) => {
      const { data: existing } = await supabase
        .from('site_settings')
        .select('id')
        .eq('key', 'announcement_bar')
        .maybeSingle();

      if (existing) {
        const { error } = await supabase
          .from('site_settings')
          .update({ value: config as any })
          .eq('id', existing.id);
        if (error) throw error;
      } else {
        const { error } = await supabase
          .from('site_settings')
          .insert([{ key: 'announcement_bar', value: config as any }]);
        if (error) throw error;
      }
    },
    onMutate: async (config) => {
      // Optimistically patch the shared site-settings-all cache so all
      // consumers see the new value immediately.
      await queryClient.cancelQueries({ queryKey: SITE_SETTINGS_QUERY_KEY });
      const previous = queryClient.getQueryData<Record<string, unknown>>(SITE_SETTINGS_QUERY_KEY);
      if (previous) {
        queryClient.setQueryData<Record<string, unknown>>(SITE_SETTINGS_QUERY_KEY, {
          ...previous,
          announcement_bar: config,
        });
      }
      return { previous };
    },
    onError: (_e, _v, ctx) => {
      if (ctx?.previous !== undefined) {
        queryClient.setQueryData(SITE_SETTINGS_QUERY_KEY, ctx.previous);
      }
    },
    onSettled: () => queryClient.invalidateQueries({ queryKey: SITE_SETTINGS_QUERY_KEY }),
  });
};
