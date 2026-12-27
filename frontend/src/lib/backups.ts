import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { supabase } from '@/integrations/supabase/client';
import { BACKEND_URL } from '@/integrations/supabase/backend';

export interface BackupFile { name: string; kind: string; bytes: number; created_at: string; rows: number | null }
export interface BackupOverview {
  files: BackupFile[]; disk_free: number | null; can_zip: boolean; can_gzip: boolean;
  state: { last_ok_at?: string | null; last_error?: string | null; last_error_at?: string | null; requested_at?: string | null; uploads_error?: string | null; stale: boolean };
}

async function call(body: Record<string, unknown>): Promise<BackupOverview> {
  const { data, error } = await supabase.functions.invoke('backup', { body });
  const msg = (data as { error?: string } | null)?.error;
  if (error || msg) throw new Error(msg || error?.message || 'Request failed');
  return data as BackupOverview;
}

export const formatBytes = (n: number) => (n >= 1e9 ? `${(n / 1e9).toFixed(1)} GB` : n >= 1e6 ? `${(n / 1e6).toFixed(1)} MB` : `${Math.max(1, Math.round(n / 1e3))} KB`);
export const KIND_LABEL: Record<string, string> = { daily: 'Daily', weekly: 'Weekly', manual: 'Manual', uploads: 'Uploads' };

/** Polls while a "Back up now" is waiting for the scheduler. */
export function useBackups() {
  return useQuery({ queryKey: ['backups'], queryFn: () => call({ action: 'list' }), refetchInterval: (q) => (q.state.data?.state.requested_at ? 5000 : false) });
}

export function useRunBackup() {
  const qc = useQueryClient();
  return useMutation({ mutationFn: () => call({ action: 'run' }), onSuccess: (d) => qc.setQueryData(['backups'], d) });
}

/** Downloads one file (the request carries the admin's sign-in, so a plain link cannot be used). */
export async function downloadBackup(name: string): Promise<void> {
  const { data: { session } } = await supabase.auth.getSession();
  const res = await fetch(`${BACKEND_URL}/functions/v1/backup`, {
    method: 'POST', headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${session?.access_token ?? ''}` },
    body: JSON.stringify({ action: 'download', file: name }),
  });
  if (!res.ok) throw new Error((await res.json().catch(() => ({}))).error || 'Download failed');
  const url = URL.createObjectURL(await res.blob());
  const a = document.createElement('a');
  a.href = url; a.download = name; document.body.appendChild(a); a.click(); a.remove();
  setTimeout(() => URL.revokeObjectURL(url), 10_000);
}
