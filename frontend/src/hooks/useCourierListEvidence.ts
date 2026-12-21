import { useQuery } from '@tanstack/react-query';
import { supabase } from '@/integrations/supabase/client';
import { courierListDisplay, type ShipmentEvidence } from '@/lib/courierListStage';

interface EvidenceRow {
  id: string;
  consignment_id: string | null;
  courier: { code: string } | null;
  binding: NonNullable<ShipmentEvidence['binding']>[];
  latest: NonNullable<ShipmentEvidence['latest']>[];
  progress: NonNullable<ShipmentEvidence['progress']>[];
  messages: NonNullable<ShipmentEvidence['message']>[];
}

/** Bounded embedded latest-per-order reads, no polling, provider calls or private disk cache. */
export function useCourierListEvidence(userId: string | undefined, orderIds: string[]) {
  return useQuery({
    queryKey: ['admin-orders', userId, 'courier-list-evidence', [...orderIds].sort(), 'provider-stage-v2'],
    enabled: !!userId && orderIds.length > 0,
    staleTime: 60_000,
    retry: false,
    refetchOnWindowFocus: false,
    refetchInterval: false,
    queryFn: async ({ signal }) => {
      const map = new Map<string, ReturnType<typeof courierListDisplay>>();
      for (let i = 0; i < orderIds.length; i += 50) {
        const { data, error } = await supabase.from('orders').select(`
          id,consignment_id,courier:couriers(code),
          binding:order_events(new_value,created_at),
          latest:courier_status_events(provider,raw_status,created_at,result),
          progress:courier_status_events(provider,raw_status,created_at,result),
          messages:courier_tracking_messages(consignment_id,provider,message,received_at)
        `).in('id', orderIds.slice(i, i + 50))
          .eq('binding.field', 'consignment_id').order('created_at', { referencedTable: 'binding', ascending: false }).limit(1, { referencedTable: 'binding' })
          .not('latest.result', 'in', '(stale,failed)').order('created_at', { referencedTable: 'latest', ascending: false }).order('id', { referencedTable: 'latest', ascending: false }).limit(1, { referencedTable: 'latest' })
          .or('target_status.eq.shipped,and(provider.eq.steadfast,raw_status.eq.pending)', { referencedTable: 'progress' })
          .eq('progress.outcome', 'intermediate').not('progress.result', 'in', '(stale,failed)')
          .order('created_at', { referencedTable: 'progress', ascending: false }).order('id', { referencedTable: 'progress', ascending: false }).limit(1, { referencedTable: 'progress' })
          .order('received_at', { referencedTable: 'messages', ascending: false }).limit(1, { referencedTable: 'messages' }).abortSignal(signal);
        if (error) throw new Error('Saved courier updates could not be loaded');
        for (const row of (data as unknown as EvidenceRow[]) ?? []) map.set(row.id, courierListDisplay({
          consignment_id: row.consignment_id, provider: row.courier?.code?.toLowerCase() ?? null,
          binding: row.binding[0] ?? null, latest: row.latest[0] ?? null, progress: row.progress[0] ?? null, message: row.messages[0] ?? null,
        }));
      }
      return map;
    },
  });
}