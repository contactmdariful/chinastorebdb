import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { supabase } from '@/integrations/supabase/client';
import { useAuth } from '@/contexts/AuthContext';
import { useAdminSetting } from '@/hooks/useAdminSetting';
import { ORDER_TEAM_DEFAULTS, ORDER_TEAM_SETTING_KEY, type NoteKind, type OrderNote, type OrderTeamSettings, type TeamMember } from '@/lib/orderTeam';

async function call<T>(body: Record<string, unknown>): Promise<T> {
  const { data, error } = await supabase.functions.invoke('order-notes', { body });
  if (error) throw new Error((data as { error?: string } | null)?.error || error.message || 'Request failed');
  if ((data as { error?: string } | null)?.error) throw new Error((data as { error: string }).error);
  return data as T;
}

/** Managers and admins may assign orders to anyone and share them out; staff only take their own. */
export function useIsOrderBoss() {
  const { userRoles } = useAuth();
  return userRoles.some((r) => ['admin', 'super_admin', 'manager'].includes(r));
}

export function useOrderTeamSettings(): OrderTeamSettings {
  const { data } = useAdminSetting<OrderTeamSettings>(ORDER_TEAM_SETTING_KEY, ORDER_TEAM_DEFAULTS);
  return data ?? ORDER_TEAM_DEFAULTS;
}

export function useOrderNotes(orderId: string | undefined) {
  return useQuery({
    queryKey: ['order-notes', orderId],
    enabled: !!orderId,
    queryFn: async () => (await call<{ notes: OrderNote[] }>({ action: 'list', order_id: orderId })).notes,
  });
}

export function useAddOrderNote(orderId: string | undefined) {
  const client = useQueryClient();
  return useMutation({
    mutationFn: (v: { body: string; kind: NoteKind; pinned?: boolean }) => call<{ note: OrderNote }>({ action: 'add', order_id: orderId, ...v }),
    onSuccess: () => {
      void client.invalidateQueries({ queryKey: ['order-notes', orderId] });
      void client.invalidateQueries({ queryKey: ['order-events', orderId] });
      void client.invalidateQueries({ queryKey: ['order-pinned-notes'] });
      void client.invalidateQueries({ queryKey: ['admin-orders'] });
    },
  });
}

export function usePinOrderNote(orderId: string | undefined) {
  const client = useQueryClient();
  return useMutation({
    mutationFn: (v: { id: string; pinned: boolean }) => call<{ ok: boolean }>({ action: 'pin', ...v }),
    onSuccess: () => {
      void client.invalidateQueries({ queryKey: ['order-notes', orderId] });
      void client.invalidateQueries({ queryKey: ['order-pinned-notes'] });
    },
  });
}

export interface PinnedNote { order_id: string; body: string; user_name: string; created_at: string }

/** Pinned notes of open orders, for the orders list. */
export function usePinnedNotes(enabled = true) {
  return useQuery({
    queryKey: ['order-pinned-notes'],
    enabled,
    staleTime: 30_000,
    refetchInterval: 60_000,
    queryFn: async () => {
      try { return (await call<{ pinned: PinnedNote[] }>({ action: 'pinned' })).pinned; } catch { return [] as PinnedNote[]; }
    },
  });
}

export function useTeamMembers(enabled = true) {
  return useQuery({
    queryKey: ['order-team-members'],
    enabled,
    staleTime: 5 * 60_000,
    queryFn: async () => (await call<{ team: TeamMember[] }>({ action: 'team' })).team,
  });
}

export function useAssignOrders() {
  const client = useQueryClient();
  return useMutation({
    mutationFn: (v: { order_ids: string[]; user_id?: string | null; mode?: 'round_robin'; user_ids?: string[] }) => call<{ assigned: number }>({ action: 'assign', ...v }),
    onSuccess: () => { void client.invalidateQueries({ queryKey: ['admin-orders'] }); void client.invalidateQueries({ queryKey: ['order-events'] }); },
  });
}
