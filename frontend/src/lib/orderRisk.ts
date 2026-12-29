import { useQuery, useMutation, useQueryClient } from '@tanstack/react-query';
import { supabase } from '@/integrations/supabase/client';

export type RiskLevel = 'green' | 'yellow' | 'red';
export interface OrderRiskInfo { level: RiskLevel; reasons: string[]; advice: string }
export interface RiskRules {
  enabled: boolean; failed_red: number; success_red_pct: number; courier_red_below: number; courier_yellow_below: number;
  duplicate_hours: number; big_first_order: number; short_address: number;
}

type RpcResult = Promise<{ data: unknown; error: { message: string } | null }>;
// Call it as a method: pulling `supabase.rpc` out on its own loses `this` ("reading 'rest'").
const rpc = (fn: string, args?: Record<string, unknown>): RpcResult => (supabase.rpc as unknown as (f: string, a?: Record<string, unknown>) => RpcResult).call(supabase, fn, args);

/** Only orders worth a staff look get a badge: green is quiet unless the order has reasons to show. */
export const riskBadgeShown = (r: OrderRiskInfo | undefined): r is OrderRiskInfo => !!r && r.level !== 'green';

export const riskLabel = (l: RiskLevel) => (l === 'red' ? 'High risk' : l === 'yellow' ? 'Check' : 'Low risk');

/** Risk advice for the orders on the page (one request; staff only). */
export function useOrderRisk(orderIds: string[], enabled = true) {
  const ids = [...new Set(orderIds)].sort().slice(0, 100);
  return useQuery({
    queryKey: ['order-risk', ids],
    enabled: enabled && ids.length > 0,
    staleTime: 60_000,
    queryFn: async () => {
      const { data, error } = await rpc('staff_order_risk', { _order_ids: ids });
      if (error) throw new Error(error.message);
      return ((Array.isArray(data) ? {} : data) ?? {}) as Record<string, OrderRiskInfo>;
    },
  });
}

export function useRiskRules() {
  return useQuery({
    queryKey: ['risk-rules'],
    queryFn: async () => {
      const { data, error } = await rpc('admin_risk_rules');
      if (error) throw new Error(error.message);
      return data as RiskRules;
    },
  });
}

export function useSaveRiskRules() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: async (rules: RiskRules) => {
      const { data, error } = await rpc('admin_risk_rules_save', { _rules: rules });
      if (error) throw new Error(error.message);
      return data as RiskRules;
    },
    onSuccess: (d) => { qc.setQueryData(['risk-rules'], d); qc.invalidateQueries({ queryKey: ['order-risk'] }); },
  });
}
