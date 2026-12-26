import { useEffect, useMemo, useState } from 'react';
import { supabase } from '@/integrations/supabase/client';
import { useAdminSetting } from '@/hooks/useAdminSetting';
import { TRACKING_HUB_DEFAULTS, mergeTrackingHub, type TrackingHubConfig } from '@/lib/trackingHub';
import { withSection, type TrackingSection } from './sections';

/** Loads the tracking config and edits ONE section of it. Saving re-reads the row first, so a change made on another page is never overwritten. */
export function useTrackingSection<K extends TrackingSection>(key: K) {
  const { data, isLoading, save } = useAdminSetting<TrackingHubConfig>('tracking_hub', TRACKING_HUB_DEFAULTS);
  const config = useMemo(() => mergeTrackingHub(data), [data]);
  const [form, setForm] = useState<TrackingHubConfig[K]>(TRACKING_HUB_DEFAULTS[key]);
  useEffect(() => { if (data) setForm(mergeTrackingHub(data)[key]); }, [data, key]);
  const patch = (p: Partial<TrackingHubConfig[K]>) => setForm((f) => ({ ...f, ...p }));
  const saveSection = async () => {
    const { data: row, error } = await supabase.from('site_settings').select('value').eq('key', 'tracking_hub').maybeSingle();
    if (error) throw error;
    await save.mutateAsync(withSection(mergeTrackingHub(row?.value), key, form));
  };
  return { config, form, patch, isLoading, saveSection, saving: save.isPending };
}
