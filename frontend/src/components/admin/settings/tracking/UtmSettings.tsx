import { toast } from 'sonner';
import { Skeleton } from '@/components/ui/skeleton';
import { TrackingCard } from './shared';
import { useTrackingSection } from './useTrackingSection';

/** Admin → Marketing → Campaign tags (UTM). */
export default function UtmSettings() {
  const { form, patch, isLoading, saveSection, saving } = useTrackingSection('utm');
  const onSave = async () => {
    try { await saveSection(); toast.success(form.enabled ? 'Campaign tags are remembered for 30 days' : 'Campaign tags saved (off)'); }
    catch (e) { toast.error((e as Error).message || 'Could not save'); }
  };
  if (isLoading) return <Skeleton className="h-48 w-full" />;
  return (
    <TrackingCard title="Campaign tags (UTM)"
      description="Remember utm_source, utm_campaign, gclid and ttclid for 30 days in the visitor's browser so later events can be matched to the ad."
      enabled={form.enabled} onEnabled={(v) => patch({ enabled: v })} switchTitle="Remember campaign tags" switchLabel="UTM on or off"
      busy={saving} onSave={onSave} link={{ href: 'https://support.google.com/analytics/answer/10917952', text: 'About UTM tags' }}>
      <p className="text-xs text-muted-foreground">Needs the visitor's Analytics permission. Nothing is sent anywhere by this switch alone; TikTok's Events API uses the saved ttclid.</p>
    </TrackingCard>
  );
}
