import { useQuery } from '@tanstack/react-query';
import { supabase } from '@/integrations/supabase/client';

/** Meta ad spend connection (token, ad account, dollar rate). Set up in Settings → Meta Pixel & CAPI; the reports only read it. */
export const URL_PARAMS = 'utm_source=facebook&utm_medium=paid&utm_campaign={{campaign.name}}&utm_term={{adset.name}}&utm_content={{ad.name}}&campaign_id={{campaign.id}}&adset_id={{adset.id}}&ad_id={{ad.id}}';

/** Where the ad spend connection is managed. */
export const AD_SPEND_SETTINGS_URL = '/admin/settings?tab=meta-tracking';

export async function adReportCall<T>(body: Record<string, unknown>): Promise<T> {
  const { data, error } = await supabase.functions.invoke('ad-report', { body });
  const err = (data as { error?: string } | null)?.error;
  if (error) throw new Error(err || error.message);
  if (err) throw new Error(err);
  return data as T;
}

export interface AdSpendSettings { has_token: boolean; account_id: string | null; account_name: string | null; currency: string | null; last_sync_at: string | null; last_error: string | null; fx_rate: number | null }

export const useAdSettings = () => useQuery({ queryKey: ['ad-report-settings'], queryFn: () => adReportCall<{ settings: AdSpendSettings }>({ action: 'settings_get' }).then((r) => r.settings) });

/** Taka per 1 unit of the ad account's currency: 1 for a BDT account, the saved rate otherwise (null = not set). */
export const fxOf = (s?: AdSpendSettings | null) => (!s?.currency || s.currency === 'BDT' ? 1 : s.fx_rate ?? null);
