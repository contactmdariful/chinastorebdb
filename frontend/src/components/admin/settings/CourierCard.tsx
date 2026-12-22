import { useEffect, useState } from 'react';
import { useMutation, useQueryClient } from '@tanstack/react-query';
import { Copy, Eye, EyeOff, Loader2, PlugZap, RefreshCw, Save, Webhook } from 'lucide-react';
import { supabase } from '@/integrations/supabase/client';
import { Button } from '@/components/ui/button';
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { Switch } from '@/components/ui/switch';
import { useToast } from '@/hooks/use-toast';
import {
  courierWebhookUrl,
  newWebhookToken,
  testCourierConnection,
  type CourierOption,
  type CourierProvider,
} from '@/lib/couriers';

export interface CourierRow {
  id: string;
  name: string;
  code: string;
  api_key: string | null;
  api_secret: string | null;
  is_active: boolean;
  settings?: Record<string, string> | null;
  webhook_token?: string | null;
}

interface Form {
  api_key: string;
  api_secret: string;
  settings: Record<string, string>;
}

const formOf = (row?: CourierRow): Form => ({
  api_key: row?.api_key ?? '',
  api_secret: row?.api_secret ?? '',
  settings: { ...(row?.settings ?? {}) },
});

const SecretInput = ({ id, value, onChange, hidden }: { id: string; value: string; onChange: (v: string) => void; hidden: boolean }) => {
  const [show, setShow] = useState(false);
  return (
    <div className="relative">
      <Input id={id} type={hidden && !show ? 'password' : 'text'} autoComplete="new-password" value={value}
        onChange={(e) => onChange(e.target.value)} className={hidden ? 'pr-10' : undefined} />
      {hidden && (
        <button type="button" aria-label={show ? 'লুকান' : 'দেখুন'} onClick={() => setShow(!show)}
          className="absolute right-0 top-0 flex h-full items-center px-3 text-muted-foreground">
          {show ? <EyeOff className="h-4 w-4" /> : <Eye className="h-4 w-4" />}
        </button>
      )}
    </div>
  );
};

/** One courier company: on/off, its API credentials and its webhook details. */
const CourierCard = ({ provider, row }: { provider: CourierProvider; row?: CourierRow }) => {
  const { toast } = useToast();
  const queryClient = useQueryClient();
  const [form, setForm] = useState<Form>(() => formOf(row));
  const [open, setOpen] = useState(!!row?.is_active);
  const [stores, setStores] = useState<CourierOption[]>([]);
  const [result, setResult] = useState<{ ok: boolean; text: string } | null>(null);
  const [testing, setTesting] = useState(false);
  const id = (k: string) => `${provider.code}-${k}`;

  const saved = JSON.stringify(row ?? null);
  useEffect(() => {
    setForm(formOf(row));
    setOpen(!!row?.is_active);
  }, [saved]); // eslint-disable-line react-hooks/exhaustive-deps

  const setting = (key: string, value: string) => setForm((f) => ({ ...f, settings: { ...f.settings, [key]: value } }));

  const save = useMutation({
    mutationFn: async (active: boolean) => {
      const settings: Record<string, string> = {};
      Object.entries(form.settings).forEach(([k, v]) => {
        if (v.trim()) settings[k] = v.trim();
      });
      // A courier that signs its messages needs a secret; make one unless one was pasted from its panel.
      if (provider.secret && provider.secret.generate && !settings.webhook_secret) settings.webhook_secret = newWebhookToken();
      const data = {
        name: row?.name ?? provider.name,
        code: provider.code,
        api_key: form.api_key.trim() || null,
        api_secret: form.api_secret.trim() || null,
        is_active: active,
        settings,
        webhook_token: row?.webhook_token || newWebhookToken(),
      };
      const { error } = row
        ? await supabase.from('couriers').update(data).eq('id', row.id)
        : await supabase.from('couriers').insert(data);
      if (error) throw error;
    },
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ['admin-couriers'] });
      queryClient.invalidateQueries({ queryKey: ['active-couriers-shipping'] });
      toast({ title: `${provider.name} সেভ হয়েছে` });
    },
    onError: (e: Error) => toast({ title: 'সেভ হয়নি', description: e.message, variant: 'destructive' }),
  });

  const toggle = (on: boolean) => {
    setOpen(on);
    if (row) save.mutate(on);
  };

  const test = async () => {
    setTesting(true);
    setResult(null);
    try {
      const found = await testCourierConnection({
        courier_code: provider.code,
        api_key: form.api_key.trim(),
        api_secret: form.api_secret.trim(),
        settings: form.settings,
      });
      setStores(found);
      if (found.length === 1) setForm((f) => ({ ...f, settings: { ...f.settings, store_id: found[0].id, store_label: found[0].name } }));
      setResult({ ok: true, text: provider.hasStore ? `সংযোগ ঠিক আছে — ${found.length}টি store পাওয়া গেছে। বাছাই করে Save দিন।` : 'সংযোগ ঠিক আছে। এবার Save দিন।' });
    } catch (e) {
      setResult({ ok: false, text: (e as Error).message });
    } finally {
      setTesting(false);
    }
  };

  const copy = (text: string, label: string) => {
    navigator.clipboard.writeText(text);
    toast({ title: `${label} কপি হয়েছে` });
  };

  const url = row?.webhook_token ? courierWebhookUrl(provider.code, row.webhook_token) : '';
  const logo = form.settings.logo_url;

  return (
    <Card>
      <CardHeader className="pb-3">
        <div className="flex items-center justify-between gap-3">
          <div className="flex min-w-0 items-center gap-3">
            {logo ? (
              <img src={logo} alt={provider.name} className="h-9 max-w-[120px] object-contain" />
            ) : (
              <span className={`flex h-9 w-9 shrink-0 items-center justify-center rounded-lg text-sm font-bold text-white ${provider.color}`}>
                {provider.name.slice(0, 2)}
              </span>
            )}
            <div className="min-w-0">
              <CardTitle className="text-base">{provider.name}</CardTitle>
              <CardDescription className="truncate">{provider.description}</CardDescription>
            </div>
          </div>
          <div className="flex items-center gap-2">
            <Label htmlFor={id('enable')} className="text-sm">{open ? 'চালু' : 'বন্ধ'}</Label>
            <Switch id={id('enable')} aria-label={`${provider.name} চালু`} checked={open} disabled={save.isPending} onCheckedChange={toggle} />
          </div>
        </div>
      </CardHeader>

      {open && (
        <CardContent className="space-y-4">
          <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
            <div className="space-y-1">
              <Label htmlFor={id('key')}>{provider.keyLabel}</Label>
              <SecretInput id={id('key')} hidden value={form.api_key} onChange={(v) => setForm((f) => ({ ...f, api_key: v }))} />
            </div>
            {provider.secretLabel && (
              <div className="space-y-1">
                <Label htmlFor={id('secret')}>{provider.secretLabel}</Label>
                <SecretInput id={id('secret')} hidden value={form.api_secret} onChange={(v) => setForm((f) => ({ ...f, api_secret: v }))} />
              </div>
            )}
            {provider.fields.map((field) => (
              <div key={field.key} className="space-y-1">
                <Label htmlFor={id(field.key)}>{field.label}</Label>
                <SecretInput id={id(field.key)} hidden={!!field.secret} value={form.settings[field.key] ?? ''} onChange={(v) => setting(field.key, v)} />
              </div>
            ))}
            {provider.hasStore && (
              <div className="space-y-1">
                <Label htmlFor={id('store')}>Pickup Store{provider.code === 'redx' ? ' (ঐচ্ছিক)' : ' *'}</Label>
                <select id={id('store')} className="h-10 w-full rounded-md border border-input bg-background px-3 text-sm"
                  value={form.settings.store_id ?? ''}
                  onChange={(e) =>
                    setForm((f) => ({ ...f, settings: { ...f.settings, store_id: e.target.value, store_label: stores.find((s) => s.id === e.target.value)?.name ?? '' } }))
                  }>
                  <option value="">{stores.length ? 'Store বাছাই করুন' : 'আগে সংযোগ পরীক্ষা করুন'}</option>
                  {form.settings.store_id && !stores.some((s) => s.id === form.settings.store_id) && (
                    <option value={form.settings.store_id}>{form.settings.store_label || form.settings.store_id}</option>
                  )}
                  {stores.map((s) => (
                    <option key={s.id} value={s.id}>{s.name}</option>
                  ))}
                </select>
              </div>
            )}
          </div>

          {provider.testable ? (
            <Button type="button" variant="outline" size="sm" disabled={testing} onClick={test}>
              {testing ? <Loader2 className="mr-2 h-4 w-4 animate-spin" /> : <PlugZap className="mr-2 h-4 w-4" />}
              {provider.hasStore ? 'সংযোগ পরীক্ষা ও Store লোড' : 'সংযোগ পরীক্ষা'}
            </Button>
          ) : (
            <p className="text-xs text-muted-foreground">এই কুরিয়ারে আগে থেকে সংযোগ পরীক্ষার ব্যবস্থা নেই; প্রথম বুকিংয়েই বোঝা যাবে।</p>
          )}
          {result && <p role="status" className={`text-sm ${result.ok ? 'text-primary' : 'text-destructive'}`}>{result.text}</p>}

          <div className="space-y-3 rounded-lg border p-3">
            <p className="flex items-center gap-1 text-sm font-semibold">
              <Webhook className="h-4 w-4" /> Webhook (স্বয়ংক্রিয় স্ট্যাটাস আপডেট)
            </p>
            <p className="text-xs text-muted-foreground">{provider.guide}</p>

            {provider.webhook && !url && <p className="text-xs font-medium">আগে Save দিন, তারপর Callback URL দেখা যাবে।</p>}

            {provider.webhook && url && (
              <div className="space-y-1">
                <Label htmlFor={id('url')}>Callback URL</Label>
                <div className="flex gap-1">
                  <Input id={id('url')} readOnly value={url} className="font-mono text-xs" />
                  <Button type="button" variant="outline" size="icon" aria-label="Callback URL কপি" onClick={() => copy(url, 'Callback URL')}>
                    <Copy className="h-4 w-4" />
                  </Button>
                </div>
              </div>
            )}

            {provider.secret && (
              <div className="space-y-1">
                <Label htmlFor={id('webhook-secret')}>{provider.secret.label}</Label>
                <div className="flex gap-1">
                  <Input id={id('webhook-secret')} autoComplete="off" className="font-mono text-xs"
                    placeholder={provider.secret.generate ? 'Save দিলে নিজে থেকে তৈরি হবে' : 'খালি রাখলে Secret Key-ই ব্যবহার হবে'}
                    value={form.settings.webhook_secret ?? ''} onChange={(e) => setting('webhook_secret', e.target.value)} />
                  {provider.secret.generate && (
                    <Button type="button" variant="outline" size="icon" aria-label="নতুন Secret তৈরি" onClick={() => setting('webhook_secret', newWebhookToken())}>
                      <RefreshCw className="h-4 w-4" />
                    </Button>
                  )}
                  <Button type="button" variant="outline" size="icon" aria-label={`${provider.secret.label} কপি`}
                    disabled={!(form.settings.webhook_secret || (!provider.secret.generate && form.api_secret))}
                    onClick={() => copy(form.settings.webhook_secret || form.api_secret, provider.secret!.label)}>
                    <Copy className="h-4 w-4" />
                  </Button>
                </div>
                <p className="text-xs text-muted-foreground">{provider.secret.help}</p>
              </div>
            )}

            {provider.integrationSecret && (
              <div className="space-y-1">
                <Label htmlFor={id('integration')}>Integration Secret (Pathao-র webhook পেজে লেখা)</Label>
                <Input id={id('integration')} autoComplete="off" className="font-mono text-xs"
                  value={form.settings.integration_secret ?? provider.integrationSecret}
                  onChange={(e) => setting('integration_secret', e.target.value)} />
                <p className="text-xs text-muted-foreground">
                  Pathao-র পেজে “X-Pathao-Merchant-Webhook-Integration-Secret” হিসেবে যে কোড লেখা আছে তার সাথে মিলিয়ে নিন। আলাদা হলে এখানে বসান।
                </p>
              </div>
            )}
          </div>

          <div className="space-y-1">
            <Label htmlFor={id('logo')}>Logo URL (ঐচ্ছিক)</Label>
            <Input id={id('logo')} type="url" placeholder="https://…/logo.png" value={form.settings.logo_url ?? ''} onChange={(e) => setting('logo_url', e.target.value)} />
          </div>

          <Button type="button" disabled={save.isPending} onClick={() => save.mutate(true)}>
            {save.isPending ? <Loader2 className="mr-2 h-4 w-4 animate-spin" /> : <Save className="mr-2 h-4 w-4" />}
            {provider.name} সেভ করুন
          </Button>
        </CardContent>
      )}
    </Card>
  );
};

export default CourierCard;
