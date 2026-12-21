import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { supabase } from '@/integrations/supabase/client';
import type { Json } from '@/integrations/supabase/types';
import { useInvalidateSiteSettings } from './useSiteSettingsAll';

/** One site_settings row for an admin form: load (with defaults) and save (upsert on key). */
export function useAdminSetting<T extends object>(key: string, defaults: T) {
  const client = useQueryClient();
  const invalidateStorefront = useInvalidateSiteSettings();
  const query = useQuery({
    queryKey: ['admin-setting', key],
    queryFn: async () => {
      const { data, error } = await supabase.from('site_settings').select('value').eq('key', key).maybeSingle();
      if (error) throw error;
      return { ...defaults, ...((data?.value ?? {}) as Partial<T>) } as T;
    },
  });
  const save = useMutation({
    mutationFn: async (value: T) => {
      const { error } = await supabase.from('site_settings').upsert({ key, value: value as unknown as Json }, { onConflict: 'key' });
      if (error) throw error;
      return value;
    },
    onSuccess: (value) => {
      client.setQueryData(['admin-setting', key], value);
      invalidateStorefront();
    },
  });
  return { ...query, save };
}
