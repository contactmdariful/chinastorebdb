import { useEffect } from 'react';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { supabase } from '@/integrations/supabase/client';
import { ADMIN_POLL_MS, subscribeQueryPolling } from '@/lib/sharedQueryPolling';

/** Same threshold as the dashboard's Low Stock list and the Inventory page. */
export const LOW_STOCK_THRESHOLD = 5;
const LOW_STOCK_CAP = 50;

export interface AdminAlerts {
  /** Incomplete checkouts (status abandoned) started in the last 24 hours. */
  incomplete24h: number;
  /** Variants of active products at or below the low-stock threshold (capped at 50). */
  lowStock: number;
  lowStockCapped: boolean;
  /** Every incomplete order not in Trash (sidebar badge). */
  incompleteTotal: number;
  /** Follow-up calls whose time has come. */
  followUpDue: number;
}

/**
 * Counts behind the header bell (pending orders come from usePendingOrdersCount).
 * Read-only head/count queries; refreshed every minute while the tab is visible.
 */
export function useAdminAlerts() {
  const client = useQueryClient();
  useEffect(() => subscribeQueryPolling(client, 'admin-header-alerts'), [client]);
  return useQuery({
    queryKey: ['admin-header-alerts'],
    staleTime: ADMIN_POLL_MS,
    queryFn: async (): Promise<AdminAlerts> => {
      const since = new Date(Date.now() - 24 * 3600_000).toISOString();
      const [incomplete, stock, incompleteAll, due] = await Promise.all([
        supabase.from('orders').select('id', { count: 'exact', head: true })
          .eq('status', 'abandoned').eq('is_deleted', false).gte('created_at', since),
        supabase.from('product_variants').select('id, products!inner(is_active)')
          .eq('products.is_active', true).lte('stock', LOW_STOCK_THRESHOLD).limit(LOW_STOCK_CAP),
        supabase.from('orders').select('id', { count: 'exact', head: true }).eq('status', 'abandoned').eq('is_deleted', false),
        supabase.from('orders').select('id', { count: 'exact', head: true }).eq('status', 'pending').eq('is_deleted', false)
          .filter('call_status', 'eq', 'waiting_for_call').filter('follow_up_at', 'lte', new Date().toISOString()),
      ]);
      const lowRows = stock.error ? [] : stock.data || [];
      return {
        incomplete24h: incomplete.error ? 0 : incomplete.count || 0,
        lowStock: lowRows.length,
        lowStockCapped: lowRows.length >= LOW_STOCK_CAP,
        incompleteTotal: incompleteAll.error ? 0 : incompleteAll.count || 0,
        followUpDue: due.error ? 0 : due.count || 0,
      };
    },
  });
}
