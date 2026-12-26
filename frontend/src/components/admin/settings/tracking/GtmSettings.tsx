import { AlertTriangle } from 'lucide-react';
import { toast } from 'sonner';
import { Skeleton } from '@/components/ui/skeleton';
import { isGtmId } from '@/lib/trackingHub';
import { Field, TrackingCard } from './shared';
import { NEVER_RUNS } from './sections';
import { useTrackingSection } from './useTrackingSection';

/** Admin → Marketing → Google Tag Manager. */
export default function GtmSettings() {
  const { config, form, patch, isLoading, saveSection, saving } = useTrackingSection('gtm');
  const ok = form.container_id === '' || isGtmId(form.container_id);
  const onSave = async () => {
    if (!ok) { toast.error('Fix the Container ID first'); return; }
    if (form.enabled && !isGtmId(form.container_id)) { toast.error('Enter a Container ID like GTM-XXXXXXX first'); return; }
    try { await saveSection(); toast.success(form.enabled ? 'Tag Manager is on for the storefront' : 'Tag Manager saved (off)'); }
    catch (e) { toast.error((e as Error).message || 'Could not save'); }
  };
  if (isLoading) return <Skeleton className="h-64 w-full" />;
  const doubled = form.enabled && (config.ga4.enabled || config.google_ads.enabled || config.tiktok.enabled);
  return (
    <TrackingCard title="Google Tag Manager"
      description={`Loads your GTM container and pushes shopping events to its data layer. ${NEVER_RUNS}`}
      enabled={form.enabled} onEnabled={(v) => patch({ enabled: v })} switchTitle="Load the Tag Manager container" switchLabel="Tag Manager on or off"
      busy={saving} onSave={onSave} link={{ href: 'https://tagmanager.google.com/', text: 'Open Tag Manager' }}>
      <Field id="gtm-id" label="Container ID" value={form.container_id} placeholder="GTM-XXXXXXX" ok={ok}
        help={ok ? 'Tag Manager → your container → the GTM-… code at the top.' : 'Starts with GTM- followed by letters and numbers.'}
        onChange={(v) => patch({ container_id: v.toUpperCase() })} />
      {doubled && (
        <p className="flex items-start gap-2 rounded-md bg-amber-50 p-3 text-xs text-amber-900 dark:bg-amber-950/40 dark:text-amber-200">
          <AlertTriangle className="mt-0.5 h-4 w-4 shrink-0" aria-hidden="true" />
          Google Analytics, Google Ads or TikTok is also switched on in the menu. If your container has its own GA4, Ads or TikTok tag, events will be counted twice. Use one or the other.
        </p>
      )}
    </TrackingCard>
  );
}
