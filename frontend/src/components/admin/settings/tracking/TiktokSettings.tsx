import { useEffect, useState } from 'react';
import { toast } from 'sonner';
import { Skeleton } from '@/components/ui/skeleton';
import { Switch } from '@/components/ui/switch';
import { useAdminSetting } from '@/hooks/useAdminSetting';
import { isTiktokId } from '@/lib/trackingHub';
import { Field, TrackingCard } from './shared';
import { NEVER_RUNS } from './sections';
import { useTrackingSection } from './useTrackingSection';

interface TrackingSecrets { tiktok_access_token: string; tiktok_test_event_code: string }
const SECRET_DEFAULTS: TrackingSecrets = { tiktok_access_token: '', tiktok_test_event_code: '' };

/** Admin → Marketing → TikTok: Pixel ID, Events API switch, access token and test code. */
export default function TiktokSettings() {
  const { form, patch, isLoading, saveSection, saving } = useTrackingSection('tiktok');
  const secrets = useAdminSetting<TrackingSecrets>('tracking_secrets', SECRET_DEFAULTS);
  const [token, setToken] = useState('');
  const [testCode, setTestCode] = useState('');
  useEffect(() => { if (secrets.data) setTestCode(secrets.data.tiktok_test_event_code ?? ''); }, [secrets.data]);

  const ok = form.pixel_id === '' || isTiktokId(form.pixel_id);
  const hasToken = !!secrets.data?.tiktok_access_token;
  const onSave = async () => {
    if (!ok) { toast.error('Fix the Pixel ID first'); return; }
    if (form.enabled && !isTiktokId(form.pixel_id)) { toast.error('TikTok needs a Pixel ID (capital letters and numbers)'); return; }
    if (form.events_api && !hasToken && !token) { toast.error('TikTok Events API needs an access token'); return; }
    try {
      await saveSection();
      const nextToken = token || secrets.data?.tiktok_access_token || '';
      if (token || testCode !== (secrets.data?.tiktok_test_event_code ?? '')) {
        await secrets.save.mutateAsync({ tiktok_access_token: nextToken, tiktok_test_event_code: testCode.trim() });
        setToken('');
      }
      toast.success('TikTok saved. Changes reach the storefront within a minute');
    } catch (e) {
      toast.error((e as Error).message || 'Could not save');
    }
  };

  if (isLoading || secrets.isLoading) return <Skeleton className="h-96 w-full" />;
  return (
    <TrackingCard title="TikTok Pixel & Events API"
      description={`TikTok Pixel in the browser. Orders are reported from our server, only after you confirm them. ${NEVER_RUNS}`}
      enabled={form.enabled} onEnabled={(v) => patch({ enabled: v })} switchTitle="Load the TikTok Pixel" switchLabel="TikTok on or off"
      busy={saving || secrets.save.isPending} onSave={onSave} link={{ href: 'https://ads.tiktok.com/', text: 'Open TikTok Ads Manager' }}>
      <Field id="tt-id" label="Pixel ID" value={form.pixel_id} placeholder="CXXXXXXXXXXXXXXXXXXX" ok={ok}
        help={ok ? 'TikTok Ads Manager → Events → Web events → your pixel.' : 'Capital letters and numbers, 10–30 characters.'}
        onChange={(v) => patch({ pixel_id: v.toUpperCase() })} />
      <div className="flex items-start justify-between gap-3 rounded-md bg-muted/40 p-3">
        <div>
          <p className="text-sm font-medium">Events API (server)</p>
          <p className="text-xs text-muted-foreground">Sends each CONFIRMED order to TikTok as a purchase (checked every 5 minutes, orders of the last 3 days). Without it TikTok gets no purchase. Cancelled, pending and incomplete orders are never sent.</p>
        </div>
        <Switch checked={form.events_api} onCheckedChange={(v) => patch({ events_api: v })} aria-label="TikTok Events API on or off" />
      </div>
      {form.events_api && (
        <div className="grid gap-3 sm:grid-cols-2">
          <Field id="tt-token" type="password" label="Events API access token" value={token}
            placeholder={hasToken ? 'Saved. Leave empty to keep' : 'Paste the token'} ok
            help="Stored on the server only. TikTok Ads Manager → Events → your pixel → Settings → Generate access token."
            onChange={setToken} />
          <Field id="tt-test" label="Test event code (optional)" value={testCode} placeholder="TEST12345" ok
            help="Only while testing in TikTok's Test Events tab. Clear it when you go live." onChange={setTestCode} />
        </div>
      )}
    </TrackingCard>
  );
}
