import { useQuery } from '@tanstack/react-query';
import { supabase } from '@/integrations/supabase/client';

interface ActivityLog {
  id: string;
  user_id: string;
  user_name: string | null;
  action: string;
  entity_type: string;
  entity_id: string | null;
  details: Record<string, any>;
  created_at: string;
}

interface UseActivityLogsOptions {
  entityType?: string;
  userId?: string;
  limit?: number;
}

export const useActivityLogs = (options: UseActivityLogsOptions = {}) => {
  const { entityType, userId, limit = 100 } = options;

  return useQuery({
    queryKey: ['activity-logs', entityType, userId, limit],
    queryFn: async (): Promise<ActivityLog[]> => {
      let query = supabase
        .from('activity_logs' as any)
        .select('*')
        .order('created_at', { ascending: false })
        .limit(limit);

      if (entityType) {
        query = query.eq('entity_type', entityType);
      }
      if (userId) {
        query = query.eq('user_id', userId);
      }

      const { data, error } = await query;
      if (error) throw error;
      return (data as any[]) || [];
    },
  });
};
