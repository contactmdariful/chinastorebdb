import { supabase } from '@/integrations/supabase/client';
import { startOfDay } from '@/lib/bdDate';

/** One load per dashboard visit; refresh is an explicit user action, never a timer. */
export function dashboardSummaryQuery() {
  return {
    queryKey: ['admin-dashboard-summary'],
    staleTime: Infinity,
    refetchOnMount: 'always' as const,
    refetchOnWindowFocus: false,
    refetchOnReconnect: false,
    refetchInterval: false as const,
    retry: false,
    queryFn: async () => {
      const { data, error } = await supabase.rpc('admin_dashboard_summary', {
        _today_start: startOfDay(new Date()).toISOString(),
      });
      if (error) throw error;
      return data as Record<string, number>;
    },
  };
}