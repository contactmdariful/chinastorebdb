import { useEffect } from 'react';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { supabase } from '@/integrations/supabase/client';
import { ADMIN_POLL_MS, subscribeQueryPolling } from '@/lib/sharedQueryPolling';

export const usePendingOrdersCount = () => {
  const client = useQueryClient();
  useEffect(() => subscribeQueryPolling(client, 'pending-orders-count'), [client]);
  return useQuery({
    queryKey: ['pending-orders-count'],
    queryFn: async () => {
      const { count, error } = await supabase
        .from('orders')
        .select('id', { count: 'exact', head: true })
        .eq('status', 'pending')
        // New orders only: pending orders moved to Follow-up calls are counted there.
        .is('call_status', null)
        .eq('is_deleted', false);

      if (error) throw error;
      return count || 0;
    },
    // Keep badge counts exact; an estimate could hide a real pending order.
    staleTime: ADMIN_POLL_MS,
  });
};
