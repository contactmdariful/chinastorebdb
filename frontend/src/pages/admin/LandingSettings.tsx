import { useEffect, useState } from 'react';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { Loader2, Sparkles } from 'lucide-react';
import { toast } from 'sonner';
import AdminLayout from '@/components/admin/AdminLayout';
import AdminPageHeader from '@/components/admin/AdminPageHeader';
import { useAuth } from '@/contexts/AuthContext';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { Switch } from '@/components/ui/switch';
import { landingApi, type LandingSettings } from '@/lib/landingPages';
import { aiApi, type AiSettings } from '@/lib/landingAi';

const Field = ({ label, hint, children }: { label: string; hint?: string; children: React.ReactNode }) => (
  <div className="space-y-1"><Label className="text-sm">{label}</Label>{children}{hint && <p className="text-xs text-muted-foreground">{hint}</p>}</div>);
const Toggle = ({ label, hint, checked, onChange }: { label: string; hint?: string; checked: boolean; onChange: (v: boolean) => void }) => (
  <div className="flex items-start justify-between gap-4"><div><p className="text-sm font-medium">{label}</p>{hint && <p className="text-xs text-muted-foreground">{hint}</p>}</div><Switch checked={checked} onCheckedChange={onChange} /></div>);

function GeneralCard() {
  const qc = useQueryClient();
  const { data } = useQuery({ queryKey: ['admin-landing-settings'], queryFn: landingApi.settings });
  const [s, setS] = useState<LandingSettings | null>(null);
  useEffect(() => { if (data && !s) setS(data.settings); }, [data]); // eslint-disable-line react-hooks/exhaustive-deps
  const save = useMutation({ mutationFn: (v: LandingSettings) => landingApi.saveSettings(v), onSuccess: (r) => { setS(r.settings); qc.invalidateQueries({ queryKey: ['admin-landing-settings'] }); qc.invalidateQueries({ queryKey: ['landing-page'] }); toast.success('Saved'); }, onError: (e: Error) => toast.error(e.message) });
  if (!s) return <Loader2 className="mx-auto h-5 w-5 animate-spin" />;
  const set = (patch: Partial<LandingSettings>) => setS({ ...s, ...patch });
  const fl = (patch: Partial<LandingSettings['floating']>) => set({ floating: { ...s.floating, ...patch } });
  return (
    <Card>
      <CardHeader><CardTitle className="text-base">All landing pages</CardTitle><CardDescription>These apply to every landing page, so you set them once.</CardDescription></CardHeader>
      <CardContent className="space-y-4">
        <Toggle label="Sticky order bar on phones" hint="A bar at the bottom with the price that scrolls to the order form." checked={s.stickyBar.enabled} onChange={(v) => set({ stickyBar: { ...s.stickyBar, enabled: v } })} />
        {s.stickyBar.enabled && <Field label="Bar button text"><Input value={s.stickyBar.label} onChange={(e) => set({ stickyBar: { ...s.stickyBar, label: e.target.value } })} placeholder="অর্ডার করুন" /></Field>}
        <Toggle label="Send AddToCart and InitiateCheckout when a visitor opens the page" hint="Off (recommended): they are sent once per visit when the visitor first clicks or types in the order form, so your audiences and reports hold people who started an order. On: they are sent on page open with no click. PageView, LandingPageView and ViewContent are always sent on open." checked={s.autoEvents === true} onChange={(v) => set({ autoEvents: v })} />
        <div className="space-y-3 rounded-lg border p-3">
          <p className="text-sm font-semibold">Floating contact buttons</p>
          <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
            <Field label="WhatsApp number" hint="With country code, e.g. 8801712345678"><Input value={s.floating.whatsapp} onChange={(e) => fl({ whatsapp: e.target.value })} inputMode="tel" /></Field>
            <Field label="Call number"><Input value={s.floating.call} onChange={(e) => fl({ call: e.target.value })} inputMode="tel" /></Field>
          </div>
          <Field label="WhatsApp message (optional)"><Input value={s.floating.message} onChange={(e) => fl({ message: e.target.value })} placeholder="আমি এই পণ্যটি সম্পর্কে জানতে চাই" /></Field>
          <Toggle label="Show on phones" checked={s.floating.mobile} onChange={(v) => fl({ mobile: v })} />
          <Toggle label="Show on desktop" checked={s.floating.desktop} onChange={(v) => fl({ desktop: v })} />
        </div>
        <Field label="Default share image (used when a page has none)"><Input value={s.defaultOg} onChange={(e) => set({ defaultOg: e.target.value })} placeholder="https://…" /></Field>
        <Field label="Default button text for new pages"><Input value={s.defaultButton} onChange={(e) => set({ defaultButton: e.target.value })} placeholder="এখনই অর্ডার করুন" /></Field>
        <Button disabled={save.isPending} onClick={() => save.mutate(s)}>{save.isPending && <Loader2 className="mr-2 h-4 w-4 animate-spin" />}Save</Button>
      </CardContent>
    </Card>
  );
}

function AiCard() {
  const qc = useQueryClient();
  const { data } = useQuery({ queryKey: ['admin-landing-ai'], queryFn: aiApi.settings, retry: false });
  const [s, setS] = useState<AiSettings | null>(null);
  const [key, setKey] = useState('');
  useEffect(() => { if (data) setS(data); }, [data]);
  const done = (r: AiSettings, msg: string) => { setS(r); setKey(''); qc.invalidateQueries({ queryKey: ['landing-ai-status'] }); qc.invalidateQueries({ queryKey: ['admin-landing-ai'] }); toast.success(msg); };
  const save = useMutation({
    mutationFn: (extra: { clear_key?: boolean } = {}) => aiApi.saveSettings({ ...(key.trim() ? { api_key: key.trim() } : {}), enabled: s!.enabled, model: s!.model, monthly_budget_usd: s!.monthly_budget_usd, daily_limit: s!.daily_limit, in_per_mtok: s!.in_per_mtok, out_per_mtok: s!.out_per_mtok, ...extra }),
    onSuccess: (r) => done(r, 'Saved'), onError: (e: Error) => toast.error(e.message),
  });
  const test = useMutation({ mutationFn: aiApi.test, onSuccess: () => { toast.success('The key works'); qc.invalidateQueries({ queryKey: ['admin-landing-ai'] }); }, onError: (e: Error) => toast.error(e.message) });
  if (!s) return <Card><CardContent className="p-6"><Loader2 className="mx-auto h-5 w-5 animate-spin" /></CardContent></Card>;
  const set = (patch: Partial<AiSettings>) => setS({ ...s, ...patch });
  const num = (v: string) => (v === '' ? 0 : Number(v));
  const pct = s.monthly_budget_usd > 0 ? Math.min(100, (s.month_spent_usd / s.monthly_budget_usd) * 100) : 0;
  return (
    <Card>
      <CardHeader>
        <CardTitle className="flex items-center gap-2 text-base"><Sparkles className="h-4 w-4" />AI builder <Badge variant={s.enabled && s.has_key ? 'default' : 'secondary'}>{s.enabled && s.has_key ? 'On' : 'Off'}</Badge></CardTitle>
        <CardDescription>Use your own Anthropic API key. After you save a key and switch it on, the AI tools appear inside the page editor: write copy, build a whole page from a short brief, and an assistant that edits the page for you. You pay Anthropic directly for what you use.</CardDescription>
      </CardHeader>
      <CardContent className="space-y-4">
        <Field label={s.has_key ? `API key (saved, ends in ${s.key_hint})` : 'Anthropic API key'} hint="Stored encrypted on your server and never shown again. Paste a new key to replace it.">
          <Input type="password" autoComplete="off" value={key} onChange={(e) => setKey(e.target.value)} placeholder={s.has_key ? '••••••••••••' : 'sk-ant-…'} />
        </Field>
        <div className="grid grid-cols-1 gap-3 sm:grid-cols-3">
          <Field label="Model"><Input value={s.model} onChange={(e) => set({ model: e.target.value })} /></Field>
          <Field label="Monthly budget (USD)" hint="AI stops when the estimate reaches this."><Input type="number" min={0} step="0.5" value={s.monthly_budget_usd} onChange={(e) => set({ monthly_budget_usd: num(e.target.value) })} /></Field>
          <Field label="Max AI runs per day"><Input type="number" min={1} value={s.daily_limit} onChange={(e) => set({ daily_limit: num(e.target.value) })} /></Field>
        </div>
        <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
          <Field label="Price per 1M input tokens (USD)" hint="Only used to estimate the cost. Check Anthropic's price list."><Input type="number" step="0.1" value={s.in_per_mtok} onChange={(e) => set({ in_per_mtok: num(e.target.value) })} /></Field>
          <Field label="Price per 1M output tokens (USD)"><Input type="number" step="0.1" value={s.out_per_mtok} onChange={(e) => set({ out_per_mtok: num(e.target.value) })} /></Field>
        </div>
        <div className="rounded-lg border p-3">
          <div className="mb-1 flex justify-between text-xs"><span>This month (estimate)</span><span>${s.month_spent_usd.toFixed(2)} of ${s.monthly_budget_usd.toFixed(2)} · {s.runs_month} runs · {s.runs_today} today</span></div>
          <div className="h-2 overflow-hidden rounded bg-muted"><div className="h-full bg-primary" style={{ width: `${pct}%` }} /></div>
        </div>
        <Toggle label="Enable the AI builder" hint={s.has_key || key ? 'Turns the AI tools on in the editor.' : 'Add an API key first.'} checked={s.enabled} onChange={(v) => set({ enabled: v })} />
        <div className="flex flex-wrap gap-2">
          <Button disabled={save.isPending || (s.enabled && !s.has_key && !key.trim())} onClick={() => save.mutate({})}>{save.isPending && <Loader2 className="mr-2 h-4 w-4 animate-spin" />}Save</Button>
          <Button variant="outline" disabled={!s.has_key || test.isPending} onClick={() => test.mutate()}>{test.isPending && <Loader2 className="mr-2 h-4 w-4 animate-spin" />}Test key</Button>
          {s.has_key && <Button variant="ghost" className="text-destructive" onClick={() => { if (confirm('Remove the saved API key? The AI builder will switch off.')) save.mutate({ clear_key: true }); }}>Remove key</Button>}
        </div>
        <p className="text-xs text-muted-foreground">The AI only writes text and suggests edits. It never writes code or customer reviews, and it only sees public product details (never cost price or customer data).</p>
      </CardContent>
    </Card>
  );
}

export default function LandingSettings() {
  const { isAdmin, isSuperAdmin } = useAuth();
  return (
    <AdminLayout>
      <AdminPageHeader title="Landing page settings" description="Options shared by every landing page, and the AI builder." />
      <div className="mx-auto max-w-3xl space-y-4"><GeneralCard />{(isAdmin || isSuperAdmin) && <AiCard />}</div>
    </AdminLayout>
  );
}
