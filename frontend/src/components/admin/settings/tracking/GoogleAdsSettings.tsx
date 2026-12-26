import { toast } from 'sonner';
import { Skeleton } from '@/components/ui/skeleton';
import { isAdsId } from '@/lib/trackingHub';
import { Field, TrackingCard } from './shared';
import { NEVER_RUNS } from './sections';
import { useTrackingSection } from './useTrackingSection';

/** Admin → Marketing → Google Ads. */
export default function GoogleAdsSettings() {
  const { form, patch, isLoading, saveSection, saving } = useTrackingSection('google_ads');
  const ok = form.conversion_id === '' || isAdsId(form.conversion_id);
  const onSave = async () => {
    if (!ok) { toast.error('Fix the Conversion ID first'); return; }
    if (form.enabled && !isAdsId(form.conversion_id)) { toast.error('Enter a Conversion ID like AW-123456789 first'); return; }
    try { await saveSection(); toast.success(form.enabled ? 'Google Ads is on for the storefront' : 'Google Ads saved (off)'); }
    catch (e) { toast.error((e as Error).message || 'Could not save'); }
  };
  if (isLoading) return <Skeleton className="h-64 w-full" />;
  return (
    <TrackingCard title="Google Ads"
      description={`Remarketing tag and shopping events. For order conversions, link GA4 to Google Ads and import its purchase event. ${NEVER_RUNS}`}
      enabled={form.enabled} onEnabled={(v) => patch({ enabled: v })} switchTitle="Load the Google Ads tag" switchLabel="Google Ads on or off"
      busy={saving} onSave={onSave} link={{ href: 'https://ads.google.com/', text: 'Open Google Ads' }}>
      <Field id="ads-id" label="Conversion ID" value={form.conversion_id} placeholder="AW-123456789" ok={ok}
        help={ok ? 'Google Ads → Goals → Conversions → Tag setup.' : 'Starts with AW- followed by numbers.'}
        onChange={(v) => patch({ conversion_id: v.toUpperCase() })} />
    </TrackingCard>
  );
}
