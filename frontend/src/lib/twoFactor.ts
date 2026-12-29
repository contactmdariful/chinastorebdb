import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { supabase } from '@/integrations/supabase/client';

export interface LoginEvent { outcome: string; ip: string | null; user_agent: string | null; created_at: string; email?: string }
export interface MySecurity { two_factor: { enabled: boolean; recovery_codes_left: number }; events: LoginEvent[] }
export interface SecurityOverview {
  staff: Array<{ id: string; email: string; roles: string[]; last_sign_in_at: string | null; two_factor: boolean }>;
  events: LoginEvent[]; failed_7d: number;
}

type RpcResult = Promise<{ data: unknown; error: { message: string } | null }>;
// Call it as a method: pulling `supabase.rpc` out on its own loses `this` ("reading 'rest'").
const rpc = (fn: string, args?: Record<string, unknown>): RpcResult => (supabase.rpc as unknown as (f: string, a?: Record<string, unknown>) => RpcResult).call(supabase, fn, args);
async function call<T>(fn: string, args?: Record<string, unknown>): Promise<T> {
  const { data, error } = await rpc(fn, args);
  if (error) throw new Error(error.message);
  return data as T;
}

export const OUTCOME_LABEL: Record<string, string> = {
  success: 'Signed in', bad_password: 'Wrong password', bad_code: 'Wrong code', needs_code: 'Password ok, code asked', locked: 'Locked (too many failures)',
};
export const outcomeLabel = (o: string) => OUTCOME_LABEL[o] ?? o;
export const outcomeBad = (o: string) => o === 'bad_password' || o === 'bad_code' || o === 'locked';

/** "Chrome on Windows" from a user agent string (good enough to recognise your own devices). */
export function deviceName(ua: string | null | undefined): string {
  if (!ua) return 'Unknown device';
  const browser = /Edg\//.test(ua) ? 'Edge' : /OPR\//.test(ua) ? 'Opera' : /Chrome\//.test(ua) ? 'Chrome' : /Firefox\//.test(ua) ? 'Firefox' : /Safari\//.test(ua) ? 'Safari' : 'Browser';
  const os = /Android/.test(ua) ? 'Android' : /iPhone|iPad|iOS/.test(ua) ? 'iOS' : /Windows/.test(ua) ? 'Windows' : /Mac OS/.test(ua) ? 'Mac' : /Linux/.test(ua) ? 'Linux' : '';
  return os ? `${browser} on ${os}` : browser;
}

export const useMySecurity = () => useQuery({ queryKey: ['my-security'], queryFn: () => call<MySecurity>('my_security') });
export const useSecurityOverview = (enabled: boolean) => useQuery({ queryKey: ['security-overview'], enabled, queryFn: () => call<SecurityOverview>('admin_security_overview') });

export function useTwoFactorActions() {
  const qc = useQueryClient();
  const refresh = () => { qc.invalidateQueries({ queryKey: ['my-security'] }); qc.invalidateQueries({ queryKey: ['security-overview'] }); };
  return {
    begin: useMutation({ mutationFn: () => call<{ secret: string; uri: string }>('two_factor_begin') }),
    confirm: useMutation({ mutationFn: (code: string) => call<{ recovery_codes: string[] }>('two_factor_confirm', { _code: code }), onSuccess: refresh }),
    disable: useMutation({ mutationFn: (v: { password: string; code: string }) => call('two_factor_disable', { _password: v.password, _code: v.code }), onSuccess: refresh }),
    reset: useMutation({ mutationFn: (userId: string) => call('admin_two_factor_reset', { _user_id: userId }), onSuccess: refresh }),
  };
}
