import { toast } from 'sonner';
import { Skeleton } from '@/components/ui/skeleton';
import { isGa4Id } from '@/lib/trackingHub';
import { Field, TrackingCard } from './shared';
import { NEVER_RUNS } from './sections';
import { useTrackingSection } from './useTrackingSection';

/** Admin → Marketing → Google Analytics 4. */
export default function Ga4Settings() {
  const { form, patch, isLoading, saveSection, saving } = useTrackingSection('ga4');
  const ok = form.measurement_id === '' || isGa4Id(form.measurement_id);
  const onSave = async () => {
    if (!ok) { toast.error('Fix the Measurement ID first'); return; }
    if (form.enabled && !isGa4Id(form.measurement_id)) { toast.error('Enter a Measurement ID like G-XXXXXXXXXX first'); return; }
    try { await saveSection(); toast.success(form.enabled ? 'Google Analytics is on for the storefront' : 'Google Analytics saved (off)'); }
    catch (e) { toast.error((e as Error).message || 'Could not save'); }
  };
  if (isLoading) return <Skeleton className="h-64 w-full" />;
  return (
    <TrackingCard title="Google Analytics 4"
      description={`Page views, product views, add to cart and checkout from the storefront. Orders are not sent from the browser. ${NEVER_RUNS}`}
      enabled={form.enabled} onEnabled={(v) => patch({ enabled: v })} switchTitle="Send storefront events to Google Analytics" switchLabel="Google Analytics on or off"
      busy={saving} onSave={onSave} link={{ href: 'https://analytics.google.com/', text: 'Open Google Analytics' }}>
      <Field id="ga4-id" label="Measurement ID" value={form.measurement_id} placeholder="G-XXXXXXXXXX" ok={ok}
        help={ok ? 'GA4 → Admin → Data streams → your web stream.' : 'Starts with G- followed by letters and numbers.'}
        onChange={(v) => patch({ measurement_id: v.toUpperCase() })} />
    </TrackingCard>
  );
}
