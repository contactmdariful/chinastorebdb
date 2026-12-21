import { useEffect, useState } from 'react';
import { AlertTriangle, ExternalLink, Loader2, Save } from 'lucide-react';
import { toast } from 'sonner';
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { Button } from '@/components/ui/button';
import { Switch } from '@/components/ui/switch';
import { Skeleton } from '@/components/ui/skeleton';
import { useAdminSetting } from '@/hooks/useAdminSetting';
import {
  TRACKING_HUB_DEFAULTS, isAdsId, isAdsLabel, isGa4Id, isGtmId, isTiktokId, mergeTrackingHub, type TrackingHubConfig,
} from '@/lib/trackingHub';

interface TrackingSecrets { tiktok_access_token: string; tiktok_test_event_code: string }
const SECRET_DEFAULTS: TrackingSecrets = { tiktok_access_token: '', tiktok_test_event_code: '' };

interface RowProps {
  title: string; hint: string; enabled: boolean; onEnabled: (v: boolean) => void; label: string; children: React.ReactNode;
}
const Section = ({ title, hint, enabled, onEnabled, label, children }: RowProps) => (
  <div className="space-y-3 rounded-lg border p-4">
    <div className="flex items-start justify-between gap-3">
      <div>
        <p className="font-medium">{title}</p>
        <p className="text-sm text-muted-foreground">{hint}</p>
      </div>
      <Switch checked={enabled} onCheckedChange={onEnabled} aria-label={label} />
    </div>
    {children}
  </div>
);

const Field = ({ id, label, value, placeholder, ok, help, onChange, type = 'text' }: {
  id: string; label: string; value: string; placeholder: string; ok: boolean; help: string; onChange: (v: string) => void; type?: string;
}) => (
  <div className="space-y-1.5">
    <Label htmlFor={id}>{label}</Label>
    <Input id={id} type={type} value={value} placeholder={placeholder} autoComplete="off" aria-invalid={!ok}
      onChange={(e) => onChange(e.target.value.trim())} />
    <p className={ok ? 'text-xs text-muted-foreground' : 'text-xs text-destructive'}>{help}</p>
  </div>
);

/** Admin → Marketing → Tracking hub. Paste an ID, switch it on, save: nothing runs until then. Meta is set up separately. */
export default function TrackingHubSettings() {
  const { data, isLoading, save } = useAdminSetting<TrackingHubConfig>('tracking_hub', TRACKING_HUB_DEFAULTS);
  const secrets = useAdminSetting<TrackingSecrets>('tracking_secrets', SECRET_DEFAULTS);
  const [form, setForm] = useState<TrackingHubConfig>(TRACKING_HUB_DEFAULTS);
  const [token, setToken] = useState('');
  const [testCode, setTestCode] = useState('');
  useEffect(() => { if (data) setForm(mergeTrackingHub(data)); }, [data]);
  useEffect(() => { if (secrets.data) setTestCode(secrets.data.tiktok_test_event_code ?? ''); }, [secrets.data]);

  const set = <K extends keyof TrackingHubConfig>(k: K, patch: Partial<TrackingHubConfig[K]>) =>
    setForm((f) => ({ ...f, [k]: { ...f[k], ...patch } }));

  const ga4Ok = form.ga4.measurement_id === '' || isGa4Id(form.ga4.measurement_id);
  const adsOk = form.google_ads.conversion_id === '' || isAdsId(form.google_ads.conversion_id);
  const labelOk = form.google_ads.purchase_label === '' || isAdsLabel(form.google_ads.purchase_label);
  const ttOk = form.tiktok.pixel_id === '' || isTiktokId(form.tiktok.pixel_id);
  const gtmOk = form.gtm.container_id === '' || isGtmId(form.gtm.container_id);
  const hasToken = !!secrets.data?.tiktok_access_token;

  const problems: string[] = [];
  if (form.ga4.enabled && !isGa4Id(form.ga4.measurement_id)) problems.push('Google Analytics needs a Measurement ID like G-XXXXXXXXXX');
  if (form.google_ads.enabled && !isAdsId(form.google_ads.conversion_id)) problems.push('Google Ads needs a Conversion ID like AW-123456789');
  if (form.tiktok.enabled && !isTiktokId(form.tiktok.pixel_id)) problems.push('TikTok needs a Pixel ID (capital letters and numbers)');
  if (form.gtm.enabled && !isGtmId(form.gtm.container_id)) problems.push('Tag Manager needs a Container ID like GTM-XXXXXXX');
  if (form.tiktok.events_api && !hasToken && !token) problems.push('TikTok Events API needs an access token');

  const onSave = async () => {
    if (!ga4Ok || !adsOk || !labelOk || !ttOk || !gtmOk) { toast.error('Fix the highlighted IDs first'); return; }
    if (problems.length) { toast.error(problems[0]); return; }
    try {
      await save.mutateAsync(form);
      const nextToken = token || secrets.data?.tiktok_access_token || '';
      if (token || testCode !== (secrets.data?.tiktok_test_event_code ?? '')) {
        await secrets.save.mutateAsync({ tiktok_access_token: nextToken, tiktok_test_event_code: testCode.trim() });
        setToken('');
      }
      toast.success('Tracking hub saved. Changes reach the storefront within a minute');
    } catch (e) {
      toast.error((e as Error).message || 'Could not save');
    }
  };

  if (isLoading || secrets.isLoading) return <Skeleton className="h-96 w-full" />;
  const busy = save.isPending || secrets.save.isPending;
  return (
    <Card>
      <CardHeader>
        <CardTitle>Tracking hub</CardTitle>
        <CardDescription>
          Google Analytics 4, Google Ads, TikTok and Google Tag Manager for the storefront. Each one stays completely off until you switch it on
          and save a valid ID. They never run on admin pages or staff browsers, and follow the visitor's Analytics / Advertising choice.
          Meta Pixel &amp; CAPI have their own page and are not changed here.
        </CardDescription>
      </CardHeader>
      <CardContent className="space-y-4">
        <Section title="Google Analytics 4" hint="Page views, product views, add to cart, checkout and orders." enabled={form.ga4.enabled}
          onEnabled={(v) => set('ga4', { enabled: v })} label="Google Analytics on or off">
          <Field id="ga4-id" label="Measurement ID" value={form.ga4.measurement_id} placeholder="G-XXXXXXXXXX" ok={ga4Ok}
            help={ga4Ok ? 'GA4 → Admin → Data streams → your web stream.' : 'Starts with G- followed by letters and numbers.'}
            onChange={(v) => set('ga4', { measurement_id: v.toUpperCase() })} />
        </Section>

        <Section title="Google Ads" hint="Remarketing tag, plus an order conversion when you add the label." enabled={form.google_ads.enabled}
          onEnabled={(v) => set('google_ads', { enabled: v })} label="Google Ads on or off">
          <div className="grid gap-3 sm:grid-cols-2">
            <Field id="ads-id" label="Conversion ID" value={form.google_ads.conversion_id} placeholder="AW-123456789" ok={adsOk}
              help={adsOk ? 'Google Ads → Goals → Conversions → Tag setup.' : 'Starts with AW- followed by numbers.'}
              onChange={(v) => set('google_ads', { conversion_id: v.toUpperCase() })} />
            <Field id="ads-label" label="Purchase conversion label (optional)" value={form.google_ads.purchase_label} placeholder="AbC-D_efG-h12" ok={labelOk}
              help={labelOk ? 'The text after the slash in the conversion ID/label pair.' : 'Letters, numbers, - and _ only.'}
              onChange={(v) => set('google_ads', { purchase_label: v })} />
          </div>
        </Section>

        <Section title="TikTok" hint="TikTok Pixel in the browser, optionally with the server-side Events API." enabled={form.tiktok.enabled}
          onEnabled={(v) => set('tiktok', { enabled: v })} label="TikTok on or off">
          <Field id="tt-id" label="Pixel ID" value={form.tiktok.pixel_id} placeholder="CXXXXXXXXXXXXXXXXXXX" ok={ttOk}
            help={ttOk ? 'TikTok Ads Manager → Events → Web events → your pixel.' : 'Capital letters and numbers, 10–30 characters.'}
            onChange={(v) => set('tiktok', { pixel_id: v.toUpperCase() })} />
          <div className="flex items-start justify-between gap-3 rounded-md bg-muted/40 p-3">
            <div>
              <p className="text-sm font-medium">Also send orders from our server (Events API)</p>
              <p className="text-xs text-muted-foreground">Helps when browsers block the pixel. The same event ID is used, so TikTok counts it once.</p>
            </div>
            <Switch checked={form.tiktok.events_api} onCheckedChange={(v) => set('tiktok', { events_api: v })} aria-label="TikTok Events API on or off" />
          </div>
          {form.tiktok.events_api && (
            <div className="grid gap-3 sm:grid-cols-2">
              <Field id="tt-token" type="password" label="Events API access token" value={token}
                placeholder={hasToken ? 'Saved — leave empty to keep' : 'Paste the token'} ok
                help="Stored on the server only. TikTok Ads Manager → Events → your pixel → Settings → Generate access token."
                onChange={setToken} />
              <Field id="tt-test" label="Test event code (optional)" value={testCode} placeholder="TEST12345" ok
                help="Only while testing in TikTok's Test Events tab. Clear it when you go live." onChange={setTestCode} />
            </div>
          )}
        </Section>

        <Section title="Google Tag Manager" hint="Loads your GTM container and pushes shopping events to its data layer." enabled={form.gtm.enabled}
          onEnabled={(v) => set('gtm', { enabled: v })} label="Tag Manager on or off">
          <Field id="gtm-id" label="Container ID" value={form.gtm.container_id} placeholder="GTM-XXXXXXX" ok={gtmOk}
            help={gtmOk ? 'Tag Manager → your container → the GTM-… code at the top.' : 'Starts with GTM- followed by letters and numbers.'}
            onChange={(v) => set('gtm', { container_id: v.toUpperCase() })} />
          {form.gtm.enabled && (form.ga4.enabled || form.google_ads.enabled || form.tiktok.enabled) && (
            <p className="flex items-start gap-2 rounded-md bg-amber-50 p-3 text-xs text-amber-900 dark:bg-amber-950/40 dark:text-amber-200">
              <AlertTriangle className="mt-0.5 h-4 w-4 shrink-0" aria-hidden="true" />
              Tag Manager is on together with another tool here. If your container also has a GA4, Ads or TikTok tag, events will be counted twice. Use one or the other.
            </p>
          )}
        </Section>

        <Section title="Campaign tags (UTM)" hint="Remember utm_source, utm_campaign, gclid and ttclid for 30 days in the visitor's browser so later events can be matched to the ad."
          enabled={form.utm.enabled} onEnabled={(v) => set('utm', { enabled: v })} label="UTM on or off">
          <p className="text-xs text-muted-foreground">Needs the visitor's Analytics permission. Nothing is sent anywhere by this switch alone; TikTok's Events API uses the saved ttclid.</p>
        </Section>

        <div className="flex flex-wrap items-center justify-between gap-3">
          <div className="flex flex-wrap gap-4 text-sm">
            <a href="https://analytics.google.com/" target="_blank" rel="noopener noreferrer" className="inline-flex items-center gap-1 text-primary hover:underline">Analytics <ExternalLink className="h-3.5 w-3.5" /></a>
            <a href="https://ads.google.com/" target="_blank" rel="noopener noreferrer" className="inline-flex items-center gap-1 text-primary hover:underline">Google Ads <ExternalLink className="h-3.5 w-3.5" /></a>
            <a href="https://ads.tiktok.com/" target="_blank" rel="noopener noreferrer" className="inline-flex items-center gap-1 text-primary hover:underline">TikTok <ExternalLink className="h-3.5 w-3.5" /></a>
            <a href="https://tagmanager.google.com/" target="_blank" rel="noopener noreferrer" className="inline-flex items-center gap-1 text-primary hover:underline">Tag Manager <ExternalLink className="h-3.5 w-3.5" /></a>
          </div>
          <Button onClick={onSave} disabled={busy} className="gap-2">
            {busy ? <Loader2 className="h-4 w-4 animate-spin" /> : <Save className="h-4 w-4" />}Save
          </Button>
        </div>
      </CardContent>
    </Card>
  );
}
