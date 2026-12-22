import { useEffect, useState } from 'react';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { Loader2, Save, PlugZap, Copy } from 'lucide-react';
import { supabase } from '@/integrations/supabase/client';
import { Button } from '@/components/ui/button';
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { Switch } from '@/components/ui/switch';
import { useToast } from '@/hooks/use-toast';
import ProviderBadge from '@/components/ProviderBadge';

type Field = { key: string; label: string; secret?: boolean; placeholder?: string };
interface ProviderDef { id: string; title: string; site: string; fields: Field[]; ipn?: boolean; note?: string }

export const PROVIDER_DEFS: ProviderDef[] = [
  { id: 'uddoktapay', title: 'UddoktaPay', site: 'https://uddoktapay.com', note: 'আপনার UddoktaPay প্যানেলের API Key ও API URL দিন (যেমন https://pay.your-domain.com/api)। Sandbox-এ https://sandbox.uddoktapay.com/api',
    fields: [{ key: 'api_key', label: 'API Key', secret: true }, { key: 'api_url', label: 'API URL', placeholder: 'https://pay.your-domain.com/api' }] },
  { id: 'sslcommerz', title: 'SSLCOMMERZ', site: 'https://www.sslcommerz.com', ipn: true,
    fields: [{ key: 'store_id', label: 'Store ID' }, { key: 'store_password', label: 'Store Password', secret: true }] },
  { id: 'paystation', title: 'PayStation', site: 'https://www.paystation.com.bd', ipn: true,
    fields: [{ key: 'merchant_id', label: 'Merchant ID' }, { key: 'password', label: 'Password', secret: true }] },
  { id: 'eps', title: 'EPS', site: 'https://eps.com.bd', ipn: true, note: 'EPS-এর endpoint SDK থেকে নেওয়া — আগে Sandbox-এ টেস্ট করে নিন।',
    fields: [{ key: 'merchant_id', label: 'Merchant ID' }, { key: 'store_id', label: 'Store ID' }, { key: 'username', label: 'Username' }, { key: 'password', label: 'Password', secret: true }, { key: 'hash_key', label: 'Hash Key', secret: true }] },
];

type One = Record<string, string | boolean | undefined>;
type All = { providers: Record<string, One> };

export default function PaymentGatewaySettings() {
  const { toast } = useToast();
  const qc = useQueryClient();
  const [state, setState] = useState<All>({ providers: {} });
  const [testing, setTesting] = useState<string | null>(null);

  const { data, isLoading } = useQuery({
    queryKey: ['admin-payment-gateways'],
    queryFn: async (): Promise<All> => {
      const [{ data: row }, { data: old }] = await Promise.all([
        supabase.from('site_settings').select('value').eq('key', 'payment_gateways').maybeSingle(),
        supabase.from('site_settings').select('value').eq('key', 'payment_gateway_secrets').maybeSingle(),
      ]);
      const saved = ((row?.value as unknown as All) ?? { providers: {} });
      const providers = { ...(saved.providers ?? {}) };
      // Carry the earlier UddoktaPay key over so nothing has to be typed again.
      const legacy = (old?.value ?? {}) as { uddoktapay_api_key?: string; uddoktapay_api_url?: string };
      if (!providers.uddoktapay && legacy.uddoktapay_api_key) {
        providers.uddoktapay = { enabled: false, sandbox: true, api_key: legacy.uddoktapay_api_key, api_url: legacy.uddoktapay_api_url || '' };
      }
      return { providers };
    },
  });
  useEffect(() => { if (data) setState(data); }, [data]);

  const set = (id: string, k: string, v: string | boolean) =>
    setState((s) => ({ providers: { ...s.providers, [id]: { ...(s.providers[id] ?? {}), [k]: v } } }));

  const save = useMutation({
    mutationFn: async () => {
      const value = JSON.parse(JSON.stringify(state));
      const { data: existing } = await supabase.from('site_settings').select('key').eq('key', 'payment_gateways').maybeSingle();
      const q = existing
        ? supabase.from('site_settings').update({ value }).eq('key', 'payment_gateways')
        : supabase.from('site_settings').insert({ key: 'payment_gateways', value });
      const { error } = await q;
      if (error) throw error;
    },
    onSuccess: () => {
      qc.invalidateQueries({ queryKey: ['admin-payment-gateways'] });
      qc.invalidateQueries({ queryKey: ['payment-providers'] });
      toast({ title: 'Payment gateway settings saved' });
    },
    onError: (e: Error) => toast({ title: 'Could not save', description: e.message, variant: 'destructive' }),
  });

  const test = async (id: string) => {
    setTesting(id);
    try {
      await save.mutateAsync();
      const { data: r, error } = await supabase.functions.invoke('payment-gateway', { body: { action: 'test', provider: id } });
      if (error) throw error;
      toast({ title: r?.ok ? 'Connection OK' : 'Connection failed', description: r?.message, variant: r?.ok ? 'default' : 'destructive' });
    } catch (e) {
      toast({ title: 'Test failed', description: (e as Error).message, variant: 'destructive' });
    } finally { setTesting(null); }
  };

  const origin = typeof window !== 'undefined' ? window.location.origin : '';

  if (isLoading) return <div className="flex justify-center py-8"><Loader2 className="h-6 w-6 animate-spin" /></div>;

  return (
    <div className="space-y-6">
      <Card>
        <CardHeader>
          <CardTitle>Payment Gateways</CardTitle>
          <CardDescription>
            শুধু Merchant ID / Password / API Key বসান, চালু করুন, Save দিন। চালু থাকলে চেকআউটে গ্রাহক Cash on Delivery বা অনলাইন পেমেন্ট বেছে নিতে পারবেন। কিছু চালু না থাকলে চেকআউট আগের মতোই থাকবে।
          </CardDescription>
        </CardHeader>
      </Card>

      {PROVIDER_DEFS.map((p) => {
        const s = state.providers[p.id] ?? {};
        return (
          <Card key={p.id}>
            <CardHeader className="pb-3">
              <div className="flex items-center justify-between gap-3">
                <div className="flex items-center gap-3">
                  <ProviderBadge id={p.id} label={p.title} logoUrl={(s.logo_url as string) || null} />
                  <a href={p.site} target="_blank" rel="noopener noreferrer" className="text-xs text-primary underline">{p.site.replace('https://', '')}</a>
                </div>
                <div className="flex items-center gap-2">
                  <Label htmlFor={`en-${p.id}`} className="text-sm">Enable</Label>
                  <Switch id={`en-${p.id}`} checked={!!s.enabled} onCheckedChange={(v) => set(p.id, 'enabled', v)} />
                </div>
              </div>
              {p.note && <p className="text-xs text-muted-foreground pt-1">{p.note}</p>}
            </CardHeader>
            <CardContent className="space-y-4">
              <div className="flex items-center justify-between rounded-lg border p-3">
                <div>
                  <Label>Sandbox mode</Label>
                  <p className="text-xs text-muted-foreground">টেস্টিং — আসল টাকা কাটবে না। Live-এ যাওয়ার আগে বন্ধ করুন।</p>
                </div>
                <Switch checked={s.sandbox !== false} onCheckedChange={(v) => set(p.id, 'sandbox', v)} />
              </div>
              <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
                {p.fields.map((f) => (
                  <div key={f.key} className="space-y-1">
                    <Label htmlFor={`${p.id}-${f.key}`}>{f.label}</Label>
                    <Input id={`${p.id}-${f.key}`} type={f.secret ? 'password' : 'text'} autoComplete="off" placeholder={f.placeholder}
                      value={(s[f.key] as string) ?? ''} onChange={(e) => set(p.id, f.key, e.target.value)} />
                  </div>
                ))}
                <div className="space-y-1 sm:col-span-2">
                  <Label htmlFor={`${p.id}-logo`}>Logo URL (optional)</Label>
                  <Input id={`${p.id}-logo`} type="url" placeholder="https://…/logo.png" value={(s.logo_url as string) ?? ''}
                    onChange={(e) => set(p.id, 'logo_url', e.target.value)} />
                  <p className="text-xs text-muted-foreground">খালি রাখলে ব্র্যান্ড-কালারের নাম ব্যাজ দেখাবে। মিডিয়া লাইব্রেরিতে লোগো আপলোড করে লিংক বসাতে পারেন।</p>
                </div>
              </div>
              {p.ipn && (
                <div className="rounded-lg bg-muted p-3 text-xs space-y-1">
                  <p className="font-medium">IPN / Callback URL (প্রোভাইডারের ড্যাশবোর্ডে চাইলে বসান)</p>
                  <div className="flex items-center gap-2">
                    <code className="break-all">{`${origin}/functions/v1/payment-gateway/ipn/${p.id}`}</code>
                    <Button type="button" variant="ghost" size="icon" className="h-6 w-6 shrink-0"
                      onClick={() => { navigator.clipboard.writeText(`${origin}/functions/v1/payment-gateway/ipn/${p.id}`); toast({ title: 'Copied' }); }}>
                      <Copy className="h-3 w-3" />
                    </Button>
                  </div>
                </div>
              )}
              {s.sandbox === false && s.enabled && (
                <p className="rounded-lg border border-yellow-500/50 bg-yellow-500/10 p-3 text-sm">⚠️ Live mode — আসল লেনদেন হবে।</p>
              )}
              <Button type="button" variant="outline" size="sm" disabled={testing === p.id} onClick={() => test(p.id)}>
                {testing === p.id ? <Loader2 className="mr-2 h-4 w-4 animate-spin" /> : <PlugZap className="mr-2 h-4 w-4" />}
                Save &amp; test connection
              </Button>
            </CardContent>
          </Card>
        );
      })}

      <Button onClick={() => save.mutate()} disabled={save.isPending}>
        {save.isPending ? <Loader2 className="mr-2 h-4 w-4 animate-spin" /> : <Save className="mr-2 h-4 w-4" />}
        Save Payment Settings
      </Button>
    </div>
  );
}
