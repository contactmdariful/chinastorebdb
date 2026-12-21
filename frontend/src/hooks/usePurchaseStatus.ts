import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { supabase } from '@/integrations/supabase/client';
import { useAuth } from '@/contexts/AuthContext';
import { livePurchaseState, sendPurchase } from '@/lib/metaPurchaseSend';

type Row = { order_id: string; status: string; error_message: string | null; sent_at: string | null; retry_count: number; event_id: string | null; has_phone: unknown };

// Rows on one page ask together: one request per tick (max 50 orders) instead of one per order.
type Waiter = { resolve: (r: Row | null) => void; reject: (e: unknown) => void };
let pending = new Map<string, Waiter[]>();
let timer: ReturnType<typeof setTimeout> | null = null;
function readRow(orderId: string): Promise<Row | null> {
  return new Promise((resolve, reject) => {
    pending.set(orderId, [...(pending.get(orderId) || []), { resolve, reject }]);
    if (timer) return;
    timer = setTimeout(async () => {
      const batch = pending; pending = new Map(); timer = null;
      const ids = [...batch.keys()];
      try {
        for (let i = 0; i < ids.length; i += 50) {
          const chunk = ids.slice(i, i + 50);
          const { data, error } = await (supabase.from('fb_purchase_events') as any).select('order_id,status,error_message,sent_at,retry_count,event_id,has_phone:payload->user_data->ph').in('order_id', chunk);
          if (error) throw error;
          for (const id of chunk) { const row = (data as Row[]).find(r => r.order_id === id) ?? null; batch.get(id)?.forEach(w => w.resolve(row)); }
        }
      } catch (e) { ids.forEach(id => batch.get(id)?.forEach(w => w.reject(e))); }
    }, 0);
  });
}

export const purchaseKey = (orderId: string) => ['admin-meta-purchase', orderId];

export function usePurchaseStatus(orderId: string, status: string, createdAt?: string) {
  const { user, hasPermission, isSuperAdmin } = useAuth();
  const queryClient = useQueryClient();
  const query = useQuery({ queryKey: [...purchaseKey(orderId), user?.id], queryFn: () => readRow(orderId), enabled: !!user, staleTime: 30_000, retry: false });
  const send = useMutation({
    mutationFn: async (withCustomerDetails: boolean = false) => {
      const r = await sendPurchase(orderId, withCustomerDetails);
      if (!r.ok) throw new Error(r.message || 'Meta did not accept the Purchase.');
      return r;
    },
    onSettled: () => queryClient.invalidateQueries({ queryKey: purchaseKey(orderId) }),
  });
  return { ...query, data: query.data === undefined ? undefined : livePurchaseState(status, createdAt, query.data), send, canEdit: isSuperAdmin || hasPermission('orders.edit') };
}
