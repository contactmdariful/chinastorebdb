import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { supabase } from '@/integrations/supabase/client';

export interface RecoveryStep { label: string; channel: 'whatsapp' | 'sms'; on: boolean; body: string; default_body: string; delay_minutes: number }
export interface RecoveryConfig {
  enabled: boolean; quiet_from: number; quiet_to: number; max_age_hours: number; cooldown_days: number; max_risk: number; sms_daily_limit: number;
  steps: Record<string, RecoveryStep>;
}
export interface RecoveryReport {
  incomplete: { count: number; value: number; recovered: number; recovered_value: number };
  stages: { phone_only: number; name_only: number; address_filled: number };
  zones: Record<string, { count: number; value: number }>;
  steps: Record<string, { channel: string; sent: number; queued: number; failed: number; skipped: number }>;
  skip_reasons: Record<string, number>;
  came_back: Record<'whatsapp' | 'sms', { orders: number; value: number }>;
}

async function call<T>(body: Record<string, unknown>): Promise<T> {
  const { data, error } = await supabase.functions.invoke('recovery', { body });
  const msg = (data as { error?: string } | null)?.error;
  if (error || msg) throw new Error(msg || error?.message || 'Request failed');
  return data as T;
}

export function useRecoveryConfig() {
  return useQuery({ queryKey: ['recovery-config'], queryFn: async () => (await call<{ config: RecoveryConfig }>({ action: 'get' })).config });
}

export function useSaveRecoveryConfig() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: async (config: Partial<RecoveryConfig>) => (await call<{ config: RecoveryConfig }>({ action: 'save', config })).config,
    onSuccess: (config) => qc.setQueryData(['recovery-config'], config),
  });
}

export function useRecoveryReport(from: string, to: string) {
  return useQuery({ queryKey: ['recovery-report', from, to], queryFn: () => call<RecoveryReport>({ action: 'report', from: from || undefined, to: to || undefined }) });
}
