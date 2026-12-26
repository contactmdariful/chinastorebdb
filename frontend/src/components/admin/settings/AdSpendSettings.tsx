import { useState } from 'react';
import { useMutation, useQueryClient } from '@tanstack/react-query';
import { toast } from 'sonner';
import { Copy, Link2, RefreshCw } from 'lucide-react';
import { Card, CardContent } from '@/components/ui/card';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { URL_PARAMS, adReportCall as call, useAdSettings } from '@/hooks/useAdSpendSettings';

function MetaConnection() {
  const qc = useQueryClient();
  const { data } = useAdSettings();
  const [token, setToken] = useState('');
  const [acct, setAcct] = useState<string | null>(null);
  const [fx, setFx] = useState<string | null>(null);
  const foreign = !!data?.currency && data.currency !== 'BDT';
  const refresh = () => { qc.invalidateQueries({ queryKey: ['ad-report-settings'] }); qc.invalidateQueries({ queryKey: ['ad-spend'] }); qc.invalidateQueries({ queryKey: ['finance-report'] }); };
  const save = useMutation({ mutationFn: () => call({ action: 'settings_save', account_id: acct ?? data?.account_id ?? '', ...(token ? { token } : {}), ...(fx !== null ? { fx_rate: fx } : {}) }), onSuccess: () => { setToken(''); toast.success('Saved'); refresh(); }, onError: (e: Error) => toast.error(e.message) });
  const test = useMutation({ mutationFn: () => call<{ ok: boolean; name?: string; currency?: string; error?: string }>({ action: 'test' }), onSuccess: (r) => { if (r.ok) toast.success(`Connected: ${r.name} (${r.currency})`); else toast.error(r.error || 'Failed'); refresh(); } });
  const sync = useMutation({ mutationFn: () => call<{ ok: boolean; rows?: number; error?: string }>({ action: 'sync', days: 90 }), onSuccess: (r) => { if (r.ok) toast.success(`Ad spend updated (${r.rows} rows)`); else toast.error(r.error || 'Failed'); refresh(); } });
  return (
    <Card><CardContent className="space-y-3 p-4">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <h3 className="flex items-center gap-2 font-semibold"><Link2 className="h-4 w-4" />Meta ad spend</h3>
        <span className={`text-xs ${data?.has_token && data.account_id ? 'text-green-700' : 'text-muted-foreground'}`}>
          {data?.has_token && data.account_id ? `Connected${data.account_name ? `: ${data.account_name}` : ''}${data.last_sync_at ? ` · updated ${new Date(data.last_sync_at.replace(' ', 'T') + 'Z').toLocaleString()}` : ''}` : 'Not connected'}
        </span>
      </div>
      <p className="text-xs text-muted-foreground">Brings your daily ad cost into the reports. This is a separate, read-only token (ads_read), not the Conversions API token above.</p>
      {data?.last_error && <p className="text-xs text-destructive">Last error from Meta: {data.last_error}</p>}
      <div className="grid gap-2 sm:grid-cols-[1fr_200px_auto]">
        <Input type="password" autoComplete="off" value={token} onChange={(e) => setToken(e.target.value)} placeholder={data?.has_token ? 'Token saved (type a new one to replace it)' : 'Paste the read-only (ads_read) access token'} />
        <Input value={acct ?? data?.account_id ?? ''} onChange={(e) => setAcct(e.target.value)} placeholder="Ad account ID (digits)" inputMode="numeric" />
        <Button onClick={() => save.mutate()} disabled={save.isPending}>Save</Button>
      </div>
      {foreign && (
        <div className="flex flex-wrap items-center gap-2 rounded-md border border-amber-300 bg-amber-50 p-2 text-xs dark:bg-amber-950/30">
          <span>Your ad account is billed in <b>{data?.currency}</b>. Taka you pay for 1 {data?.currency}:</span>
          <Input className="h-8 w-28" inputMode="decimal" value={fx ?? (data?.fx_rate ? String(data.fx_rate) : '')} onChange={(e) => setFx(e.target.value)} placeholder="e.g. 128" />
          <span className="text-muted-foreground">then Save. Spend, cost per order and ROAS are shown in taka with this rate.</span>
        </div>)}
      <div className="flex flex-wrap gap-2">
        <Button size="sm" variant="outline" onClick={() => test.mutate()} disabled={test.isPending || !data?.has_token}>Test connection</Button>
        <Button size="sm" variant="outline" onClick={() => sync.mutate()} disabled={sync.isPending || !data?.has_token}><RefreshCw className={`mr-1 h-3.5 w-3.5 ${sync.isPending ? 'animate-spin' : ''}`} />Load last 90 days now</Button>
      </div>
      <p className="text-xs text-muted-foreground">Read only: the site never changes your ads. Spend refreshes every hour by itself. The token is stored encrypted and is never shown again.</p>
    </CardContent></Card>
  );
}

function UrlParamsCard() {
  return (
    <Card><CardContent className="space-y-2 p-4 text-sm">
      <h3 className="font-semibold">To see which ad every order came from</h3>
      <p className="text-xs text-muted-foreground">In Meta Ads Manager, open each ad → Tracking → URL parameters, and paste this (same text for every ad). Orders placed after that show their campaign, ad set and ad in Reports → Sources &amp; Ads.</p>
      <div className="flex items-start gap-2"><code className="block flex-1 break-all rounded bg-muted p-2 text-[11px]">{URL_PARAMS}</code>
        <Button size="sm" variant="outline" aria-label="Copy URL parameters" onClick={() => { void navigator.clipboard?.writeText(URL_PARAMS); toast.success('Copied'); }}><Copy className="h-3.5 w-3.5" /></Button></div>
      <p className="text-xs text-muted-foreground">Orders typed in by staff count under the channel they pick (Messenger, WhatsApp, Call …). Messenger / WhatsApp chats started from a click-to-message ad are not matched to the ad yet.</p>
    </CardContent></Card>
  );
}

/** Ad spend connection and the ad link tags, shown under the Meta Pixel & CAPI settings. */
export default function AdSpendSettings() {
  return <div className="space-y-4"><MetaConnection /><UrlParamsCard /></div>;
}
