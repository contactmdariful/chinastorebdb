import { useEffect, useState } from 'react';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { Plus, Trash2 } from 'lucide-react';
import { supabase } from '@/integrations/supabase/client';
import { Input } from '@/components/ui/input';
import { Button } from '@/components/ui/button';
import { Switch } from '@/components/ui/switch';
import { useToast } from '@/hooks/use-toast';

/** One PageView with a Test Event Code to one Pixel (main or additional), with that Pixel's saved token. Test Events only. */
export async function sendPixelTest(pixel: string, code: string): Promise<string> {
  const { data, error } = await supabase.functions.invoke('meta-pixel-test', { body: { pixel, test_event_code: code.trim() } });
  const d = (data ?? {}) as { ok?: boolean; events_received?: number; error?: string };
  if (error && !d.error) return `Failed: ${error.message}`;
  return d.ok ? `Meta accepted the test event (${d.events_received ?? 0} received). Look in Events Manager → this Pixel → Test Events.` : `Not sent: ${d.error || 'unknown reason'}`;
}

export interface ExtraPixel { id: string; browser: boolean; server: boolean }
const MAX = 5;
const tokenKey = (id: string) => `meta_extra_capi_${id}`;

/** Validates the list before saving: digits only, no duplicates, not the main Pixel. */
export function checkExtraPixels(list: ExtraPixel[], main: string): string | null {
  const seen = new Set<string>();
  for (const p of list) {
    if (!/^\d{5,30}$/.test(p.id)) return 'Each Pixel ID must be 5–30 digits';
    if (p.id === main) return 'The main Pixel is already used; add only the other Pixels here';
    if (seen.has(p.id)) return 'The same Pixel is listed twice';
    seen.add(p.id);
  }
  return list.length > MAX ? `At most ${MAX} additional Pixels` : null;
}

/**
 * Additional Meta Pixels. Every browser event (same eventID) and every server event (same event_id) also goes to these,
 * so each Pixel deduplicates on its own. Each Pixel's Conversions API token is stored server-side and never read back.
 */
export default function ExtraPixels({ mainPixel }: { mainPixel: string }) {
  const qc = useQueryClient();
  const { toast } = useToast();
  const [list, setList] = useState<ExtraPixel[] | null>(null);
  const [tokens, setTokens] = useState<Record<string, string>>({});
  const [codes, setCodes] = useState<Record<string, string>>({});
  const [results, setResults] = useState<Record<string, string>>({});
  const [testing, setTesting] = useState<string | null>(null);
  const cfg = useQuery({ queryKey: ['admin-meta-public-config'], queryFn: async () => {
    const { data, error } = await supabase.from('site_settings').select('value').eq('key', 'meta_tracking_config').maybeSingle();
    if (error) throw error; return (data?.value || {}) as Record<string, unknown>;
  } });
  // Which Pixels have a token: only the keys come back, never the values.
  const saved = useQuery({ queryKey: ['admin-meta-extra-tokens'], queryFn: async () => {
    const { data, error } = await supabase.from('site_settings').select('key,updated_at').like('key', 'meta_extra_capi_%');
    if (error) throw error; return new Map((data ?? []).map((r: { key: string; updated_at: string | null }) => [r.key, r.updated_at]));
  } });
  useEffect(() => {
    if (list !== null || !cfg.data) return;
    const raw = Array.isArray(cfg.data.extra_pixels) ? cfg.data.extra_pixels as Record<string, unknown>[] : [];
    setList(raw.map((p) => ({ id: String(p.id ?? ''), browser: p.browser !== false, server: p.server !== false })));
  }, [cfg.data, list]);

  const save = useMutation({
    mutationFn: async () => {
      const clean = (list ?? []).map((p) => ({ ...p, id: p.id.trim() })).filter((p) => p.id !== '');
      const err = checkExtraPixels(clean, mainPixel);
      if (err) throw new Error(err);
      for (const [id, t0] of Object.entries(tokens)) {
        const t = t0.replace(/\s+/g, '');
        if (t && !/^[A-Za-z0-9]{40,}$/.test(t)) throw new Error(`Access token for ${id} looks invalid`);
      }
      // Merge into the newest saved settings, so nothing else in them is overwritten.
      const { data: fresh, error: e1 } = await supabase.from('site_settings').select('value').eq('key', 'meta_tracking_config').maybeSingle();
      if (e1) throw e1;
      const { error } = await supabase.from('site_settings').upsert({ key: 'meta_tracking_config', value: { ...((fresh?.value as object) || {}), extra_pixels: clean } }, { onConflict: 'key' });
      if (error) throw error;
      for (const [id, t0] of Object.entries(tokens)) {
        const t = t0.replace(/\s+/g, '');
        if (!t || !clean.some((p) => p.id === id)) continue;
        const { error: e2 } = await supabase.from('site_settings').upsert({ key: tokenKey(id), value: { token: t } }, { onConflict: 'key' });
        if (e2) throw e2;
      }
      // Tokens of Pixels removed from the list are deleted.
      for (const key of saved.data?.keys() ?? []) {
        if (!clean.some((p) => tokenKey(p.id) === key)) await supabase.from('site_settings').delete().eq('key', key);
      }
      return clean;
    },
    onSuccess: (clean) => {
      setTokens({}); setList(clean);
      void qc.invalidateQueries({ queryKey: ['admin-meta-public-config'] }); void qc.invalidateQueries({ queryKey: ['admin-meta-extra-tokens'] }); void qc.invalidateQueries({ queryKey: ['site-settings-all'] });
      toast({ title: 'Additional Pixels saved' });
    },
    onError: (e) => toast({ title: (e as Error).message, variant: 'destructive' }),
  });

  const rows = list ?? [];
  const set = (i: number, patch: Partial<ExtraPixel>) => setList(rows.map((p, j) => (j === i ? { ...p, ...patch } : p)));
  return (
    <div className="space-y-3 rounded-lg border p-3">
      <div>
        <p className="font-medium">Additional Pixels</p>
        <p className="text-xs text-muted-foreground">Every event also goes to these Pixels, with the same event ID (each Pixel removes its own duplicates). The main Pixel above keeps working exactly as before. Each Pixel needs its own Conversions API token (Events Manager → that Pixel → Settings → Generate access token) for the server copy.</p>
      </div>
      {rows.map((p, i) => {
        const hasToken = saved.data?.has(tokenKey(p.id.trim()));
        return (
          <div key={i} className="space-y-2 rounded-md bg-muted/40 p-2">
            <div className="flex gap-2">
              <Input aria-label={`Additional Pixel ${i + 1} ID`} inputMode="numeric" placeholder="Pixel ID" value={p.id} onChange={(e) => set(i, { id: e.target.value.trim() })} />
              <Button type="button" variant="ghost" size="icon" aria-label="Remove Pixel" onClick={() => setList(rows.filter((_, j) => j !== i))}><Trash2 className="h-4 w-4" /></Button>
            </div>
            <Input type="password" autoComplete="off" aria-label={`Access token for Pixel ${i + 1}`} placeholder={hasToken ? 'Token saved (type a new one to replace it)' : 'Conversions API access token for this Pixel'}
              value={tokens[p.id] ?? ''} onChange={(e) => setTokens({ ...tokens, [p.id]: e.target.value })} />
            {hasToken
              ? <p className="text-xs text-green-700">✓ Token saved on the server{saved.data?.get(tokenKey(p.id.trim())) ? ` (last updated ${new Date(String(saved.data.get(tokenKey(p.id.trim())))).toLocaleString()})` : ''}. For security it is never shown again — the empty box is normal.</p>
              : p.server ? <p className="text-xs text-amber-600">No token saved yet: the server copy (CAPI) goes out only after you add one.</p> : null}
            {hasToken && (
              <div className="flex flex-wrap items-center gap-2">
                <Input className="h-8 w-40" aria-label={`Test event code for Pixel ${i + 1}`} placeholder="Test Event Code" value={codes[p.id] ?? ''} onChange={(e) => setCodes({ ...codes, [p.id]: e.target.value })} />
                <Button type="button" size="sm" variant="outline" disabled={!codes[p.id]?.trim() || testing === p.id}
                  onClick={async () => { setTesting(p.id); setResults({ ...results, [p.id]: await sendPixelTest(p.id.trim(), codes[p.id] ?? '') }); setTesting(null); }}>
                  {testing === p.id ? 'Sending…' : 'Send test'}</Button>
                <span className="text-[11px] text-muted-foreground">Code from Events Manager → this Pixel → Test Events.</span>
                {results[p.id] && <p className={`w-full text-xs ${results[p.id].startsWith('Meta accepted') ? 'text-green-700' : 'text-destructive'}`}>{results[p.id]}</p>}
              </div>)}
            <div className="flex flex-wrap gap-4 text-xs">
              <label className="flex items-center gap-2"><Switch checked={p.browser} onCheckedChange={(v) => set(i, { browser: v })} />Browser Pixel</label>
              <label className="flex items-center gap-2"><Switch checked={p.server} onCheckedChange={(v) => set(i, { server: v })} />Server (CAPI){p.server && !hasToken && !tokens[p.id] ? <span className="text-amber-600">needs a token</span> : null}</label>
            </div>
          </div>
        );
      })}
      <div className="flex flex-wrap gap-2">
        {rows.length < MAX && <Button type="button" variant="outline" size="sm" onClick={() => setList([...rows, { id: '', browser: true, server: true }])}><Plus className="mr-1 h-4 w-4" />Add Pixel</Button>}
        <Button type="button" size="sm" onClick={() => save.mutate()} disabled={save.isPending || list === null}>Save additional Pixels</Button>
      </div>
    </div>
  );
}
