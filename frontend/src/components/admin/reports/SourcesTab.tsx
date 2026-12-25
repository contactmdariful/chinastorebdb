import { useState } from 'react';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { toast } from 'sonner';
import { Copy, Link2, RefreshCw } from 'lucide-react';
import { supabase } from '@/integrations/supabase/client';
import { bdDayStartIso, bdDayEndIso } from '@/lib/bdDate';
import type { DateRange } from '@/hooks/useReports';
import ReportDateFilter from './ReportDateFilter';
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from '@/components/ui/table';
import { Skeleton } from '@/components/ui/skeleton';
import { Card, CardContent } from '@/components/ui/card';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { exportToCsv } from '@/lib/exportCsv';
import { CHANNEL_LABEL } from '@/lib/orderSource';
import { byAd, byChannel, perDelivered, rate, roas, type Row, type Spend } from '@/lib/sourceReport';

interface Props { dateRange: DateRange; onDateChange: (r: DateRange) => void }

export const URL_PARAMS = 'utm_source=facebook&utm_medium=paid&utm_campaign={{campaign.name}}&utm_term={{adset.name}}&utm_content={{ad.name}}&campaign_id={{campaign.id}}&adset_id={{adset.id}}&ad_id={{ad.id}}';

const taka = (n: number | null) => (n == null ? '-' : `৳${Math.round(n).toLocaleString('en-US')}`);
const pct = (n: number | null) => (n == null ? '-' : `${n}%`);
const day = (iso: string) => iso.slice(0, 10);

async function call<T>(body: Record<string, unknown>): Promise<T> {
  const { data, error } = await supabase.functions.invoke('ad-report', { body });
  const err = (data as { error?: string } | null)?.error;
  if (error) throw new Error(err || error.message);
  if (err) throw new Error(err);
  return data as T;
}

interface Settings { has_token: boolean; account_id: string | null; account_name: string | null; currency: string | null; last_sync_at: string | null; last_error: string | null; fx_rate: number | null }

const useAdSettings = () => useQuery({ queryKey: ['ad-report-settings'], queryFn: () => call<{ settings: Settings }>({ action: 'settings_get' }).then((r) => r.settings) });

/** Taka per 1 unit of the ad account's currency: 1 for a BDT account, the saved rate otherwise (null = not set). */
export const fxOf = (s?: Settings | null) => (!s?.currency || s.currency === 'BDT' ? 1 : s.fx_rate ?? null);

function MetaConnection() {
  const qc = useQueryClient();
  const { data } = useAdSettings();
  const [token, setToken] = useState('');
  const [acct, setAcct] = useState<string | null>(null);
  const [fx, setFx] = useState<string | null>(null);
  const foreign = !!data?.currency && data.currency !== 'BDT';
  const refresh = () => { qc.invalidateQueries({ queryKey: ['ad-report-settings'] }); qc.invalidateQueries({ queryKey: ['ad-spend'] }); };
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

function RowsTable({ rows, ads }: { rows: Row[]; ads?: boolean }) {
  return (
    <div className="overflow-x-auto rounded-md border">
      <Table>
        <TableHeader><TableRow>
          {ads ? <TableHead className="min-w-[220px]">Campaign › Ad set › Ad</TableHead> : <TableHead>Source</TableHead>}
          <TableHead className="text-right">Orders</TableHead><TableHead className="text-right">Confirmed</TableHead><TableHead className="text-right">Delivered</TableHead>
          <TableHead className="text-right">Returned</TableHead><TableHead className="text-right">Cancelled</TableHead><TableHead className="text-right">Delivered ৳</TableHead>
          {ads && <><TableHead className="text-right">Spend</TableHead><TableHead className="text-right">Cost / delivered</TableHead><TableHead className="text-right">Real ROAS</TableHead></>}
        </TableRow></TableHeader>
        <TableBody>
          {rows.length === 0 && <TableRow><TableCell colSpan={ads ? 10 : 7} className="py-6 text-center text-sm text-muted-foreground">No orders in this period.</TableCell></TableRow>}
          {rows.map((r) => (
            <TableRow key={r.key}>
              <TableCell>{ads ? <div className="text-xs"><div className="text-muted-foreground">{r.campaign || '-'} › {r.adset || '-'}</div><div className="font-medium">{r.ad}</div></div>
                : <span className="font-medium">{CHANNEL_LABEL[r.channel] ?? (r.channel === 'unknown' ? 'Unknown (older orders)' : r.channel)}</span>}</TableCell>
              <TableCell className="text-right">{r.orders}</TableCell>
              <TableCell className="text-right">{r.confirmed} <span className="text-xs text-muted-foreground">{pct(rate(r.confirmed, r.orders))}</span></TableCell>
              <TableCell className="text-right">{r.delivered}</TableCell>
              <TableCell className="text-right">{r.returned}</TableCell>
              <TableCell className="text-right">{r.cancelled}</TableCell>
              <TableCell className="text-right">{taka(r.deliveredRevenue)}</TableCell>
              {ads && <><TableCell className="text-right">{taka(r.spend)}</TableCell><TableCell className="text-right">{taka(perDelivered(r))}</TableCell>
                <TableCell className={`text-right font-semibold ${(roas(r) ?? 0) >= 1 ? 'text-green-700' : roas(r) != null ? 'text-red-600' : ''}`}>{roas(r) == null ? '-' : `${roas(r)!.toFixed(2)}x`}</TableCell></>}
            </TableRow>
          ))}
        </TableBody>
      </Table>
    </div>
  );
}

const SourcesTab = ({ dateRange, onDateChange }: Props) => {
  const { data, isLoading } = useQuery({
    queryKey: ['order-sources', dateRange.from, dateRange.to],
    queryFn: async () => {
      let q = supabase.from('orders').select('status,total,src_channel,utm_campaign,utm_term,utm_content,campaign_id,adset_id,ad_id').eq('is_deleted', false).limit(10000);
      if (dateRange.from) q = q.gte('created_at', bdDayStartIso(dateRange.from));
      if (dateRange.to) q = q.lte('created_at', bdDayEndIso(dateRange.to));
      const { data, error } = await q;
      if (error) throw error;
      return (data ?? []) as any[];
    },
  });
  const { data: extra } = useQuery({
    queryKey: ['ad-spend', dateRange.from, dateRange.to],
    queryFn: () => call<{ spend: Spend[]; clicks: { channel: string; page: string; src_channel: string; ad_key: string; clicks: number }[] }>({ action: 'data', from: dateRange.from ? day(dateRange.from) : '', to: dateRange.to ? day(dateRange.to) : '' })
      .catch(() => ({ spend: [], clicks: [] })),
  });
  const { data: adSettings } = useAdSettings();
  const fxRate = fxOf(adSettings);
  const rawSpend = extra?.spend ?? [];
  // Spend in taka; without a rate for a foreign-currency account, no spend is joined (cost and ROAS stay blank).
  const spend: Spend[] = fxRate == null ? [] : rawSpend.map((x) => ({ ...x, spend: Number(x.spend || 0) * fxRate }));
  const clicks = extra?.clicks;
  const needRate = fxRate == null && rawSpend.length > 0;
  const channels = byChannel(data ?? []);
  const ads = byAd(data ?? [], spend ?? []);
  const totalSpend = (spend ?? []).reduce((s, x) => s + Number(x.spend || 0), 0);
  const adRows = ads.filter((r) => r.channel.endsWith('_ad') || r.spend != null);
  const delivered = adRows.reduce((s, r) => s + r.delivered, 0), revenue = adRows.reduce((s, r) => s + r.deliveredRevenue, 0);
  const clickGroups = new Map<string, { channel: string; page: string; src: string; clicks: number }>();
  for (const c of clicks ?? []) { const k = `${c.channel}|${c.page}|${c.src_channel}`; const g = clickGroups.get(k) ?? { channel: c.channel, page: c.page, src: c.src_channel, clicks: 0 }; g.clicks += Number(c.clicks) || 0; clickGroups.set(k, g); }
  const clickRows = [...clickGroups.values()].sort((a, b) => b.clicks - a.clicks);
  const clickTotal = (ch: string) => clickRows.filter((r) => r.channel === ch).reduce((s, r) => s + r.clicks, 0);

  return (
    <div className="space-y-4">
      <ReportDateFilter hideSearch search="" onSearchChange={() => {}} dateRange={dateRange} onDateChange={onDateChange}
        onExport={() => exportToCsv('orders-by-ad', ads.map((r) => ({ campaign: r.campaign, adset: r.adset, ad: r.ad, ad_id: r.ad_id, orders: r.orders, confirmed: r.confirmed, delivered: r.delivered, returned: r.returned, cancelled: r.cancelled, delivered_revenue: r.deliveredRevenue, spend: r.spend, cost_per_delivered: perDelivered(r), roas: roas(r) })) as any)} />
      {needRate && <p className="rounded-md border border-amber-300 bg-amber-50 p-2 text-xs dark:bg-amber-950/30">Ad spend is in {adSettings?.currency}. Enter the taka rate in "Meta ad spend" below to see spend, cost per delivered order and ROAS.</p>}
      <div className="grid gap-3 sm:grid-cols-4">
        {[['Ad spend', taka(totalSpend || null)], ['Delivered from ads', String(delivered)], ['Cost / delivered order', taka(totalSpend && delivered ? totalSpend / delivered : null)], ['Real ROAS (delivered ৳ ÷ spend)', totalSpend ? `${(revenue / totalSpend).toFixed(2)}x` : '-']].map(([k, v]) => (
          <Card key={k}><CardContent className="p-3"><p className="text-xs text-muted-foreground">{k}</p><p className="text-xl font-bold">{v}</p></CardContent></Card>
        ))}
      </div>
      {isLoading ? <Skeleton className="h-40 w-full" /> : <>
        <h3 className="font-semibold">Orders by source</h3>
        <RowsTable rows={channels} />
        <h3 className="font-semibold">Orders by ad</h3>
        <RowsTable rows={adRows} ads />
      </>}
      <h3 className="font-semibold">WhatsApp / Call / Messenger button clicks</h3>
      <div className="grid gap-3 sm:grid-cols-3">
        {(['whatsapp', 'call', 'messenger'] as const).map((c) => <Card key={c}><CardContent className="p-3"><p className="text-xs text-muted-foreground">{CHANNEL_LABEL[c]}</p><p className="text-xl font-bold">{clickTotal(c)}</p></CardContent></Card>)}
      </div>
      {clickRows.length > 0 && (
        <div className="overflow-x-auto rounded-md border"><Table>
          <TableHeader><TableRow><TableHead>Button</TableHead><TableHead>Page</TableHead><TableHead>Visitor came from</TableHead><TableHead className="text-right">Clicks</TableHead></TableRow></TableHeader>
          <TableBody>{clickRows.slice(0, 50).map((r, i) => <TableRow key={i}><TableCell>{CHANNEL_LABEL[r.channel]}</TableCell><TableCell className="text-xs">{r.page}</TableCell><TableCell>{CHANNEL_LABEL[r.src] ?? r.src}</TableCell><TableCell className="text-right">{r.clicks}</TableCell></TableRow>)}</TableBody>
        </Table></div>)}
      <Card><CardContent className="space-y-2 p-4 text-sm">
        <h3 className="font-semibold">To see which ad every order came from</h3>
        <p className="text-xs text-muted-foreground">In Meta Ads Manager, open each ad → Tracking → URL parameters, and paste this (same text for every ad). Orders placed after that show their campaign, ad set and ad here.</p>
        <div className="flex items-start gap-2"><code className="block flex-1 break-all rounded bg-muted p-2 text-[11px]">{URL_PARAMS}</code>
          <Button size="sm" variant="outline" onClick={() => { void navigator.clipboard?.writeText(URL_PARAMS); toast.success('Copied'); }}><Copy className="h-3.5 w-3.5" /></Button></div>
        <p className="text-xs text-muted-foreground">Orders typed in by staff count under the channel they pick (Messenger, WhatsApp, Call …). Messenger / WhatsApp chats started from a click-to-message ad are not matched to the ad yet.</p>
      </CardContent></Card>
      <MetaConnection />
    </div>
  );
};

export default SourcesTab;
