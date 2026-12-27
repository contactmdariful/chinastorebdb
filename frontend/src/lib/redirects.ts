import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { invokeFunction } from '@/lib/teamFunction';

export interface RedirectRow { id: string; from_path: string; to_path: string; source: 'auto' | 'manual'; hits: number; last_hit_at: string | null; created_at: string }

const KEY = ['admin-redirects'];

export function useRedirects() {
  return useQuery({ queryKey: KEY, queryFn: async () => (await invokeFunction<{ redirects: RedirectRow[] }>('redirects', { action: 'list' })).redirects });
}

export function useRedirectActions() {
  const qc = useQueryClient();
  const done = () => qc.invalidateQueries({ queryKey: KEY });
  return {
    save: useMutation({ mutationFn: (v: { from: string; to: string }) => invokeFunction('redirects', { action: 'save', ...v }), onSuccess: done }),
    remove: useMutation({ mutationFn: (id: string) => invokeFunction('redirects', { action: 'delete', id }), onSuccess: done }),
  };
}

/** The same rule the server applies to the old address: only landing-page links are answered by it. */
export function validFrom(raw: string): string | null {
  let p = raw.trim().replace(/^https?:\/\/[^/]+/i, '').split(/[?#]/)[0];
  try { p = decodeURIComponent(p); } catch { /* keep as typed */ }
  if (!p.startsWith('/')) p = `/${p}`;
  if (p.length > 1) p = p.replace(/\/+$/, '');
  return /^\/lp\/[^/]+$/.test(p) ? p : null;
}

export function validTo(raw: string): boolean {
  const t = raw.trim();
  if (/^https?:\/\/\S+$/i.test(t)) return true;
  return t.startsWith('/') && !t.startsWith('//') && t.length <= 500;
}
