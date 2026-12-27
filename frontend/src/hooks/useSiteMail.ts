import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { supabase } from '@/integrations/supabase/client';

export interface MailEvent { label: string; to_staff: boolean; on: boolean; subject: string; body: string; default_subject: string; default_body: string }
export interface MailConfig {
  enabled: boolean; host: string; port: number; encryption: 'tls' | 'ssl'; username: string; has_password: boolean;
  from_address: string; from_name: string; reply_to: string; daily_limit: number; alert_emails: string[];
  events: Record<string, MailEvent>;
}
/** What the admin sends on save: the password only when one was typed. */
export type MailConfigInput = Omit<MailConfig, 'has_password'> & { password?: string; clear_password?: boolean };
export interface MailMessage { id: string; kind: string; order_id: string | null; to_email: string; subject: string; status: string; attempts: number; last_error: string | null; sent_at: string | null; created_at: string }
export interface DnsFinding { ok: boolean; hint: string; record?: string | null; selector?: string | null; policy?: string | null }
export interface DnsReport { domain: string; spf: DnsFinding; dkim: DnsFinding; dmarc: DnsFinding }

async function call<T>(body: Record<string, unknown>): Promise<T> {
  const { data, error } = await supabase.functions.invoke('site-mail', { body });
  const msg = (data as { error?: string } | null)?.error;
  if (error || msg) throw new Error(msg || error?.message || 'Request failed');
  return data as T;
}

export function useMailConfig() {
  return useQuery({ queryKey: ['site-mail-config'], queryFn: () => call<{ config: MailConfig; sent_today: number }>({ action: 'get' }) });
}

export function useSaveMailConfig() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: async (config: Partial<MailConfigInput>) => (await call<{ config: MailConfig }>({ action: 'save', config })).config,
    onSuccess: () => qc.invalidateQueries({ queryKey: ['site-mail-config'] }),
  });
}

export function useSendTestMail() {
  return useMutation({ mutationFn: (to: string) => call<{ ok: boolean; error?: string }>({ action: 'test', to }) });
}

export function useMailDns() {
  return useMutation({ mutationFn: () => call<DnsReport>({ action: 'dns' }) });
}

export function useMailLog(status: string) {
  return useQuery({
    queryKey: ['site-mail-log', status], refetchInterval: 30000,
    queryFn: () => call<{ counts: Record<string, number>; messages: MailMessage[]; sent_today: number }>({ action: 'log', status: status || undefined }),
  });
}

export function useRetryMail() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: (id: string) => call<{ ok: boolean }>({ action: 'retry', id }),
    onSuccess: () => qc.invalidateQueries({ queryKey: ['site-mail-log'] }),
  });
}
