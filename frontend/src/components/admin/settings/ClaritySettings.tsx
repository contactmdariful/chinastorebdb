import { useEffect, useState } from 'react';
import { ExternalLink, Loader2, Save } from 'lucide-react';
import { toast } from 'sonner';
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { Button } from '@/components/ui/button';
import { Switch } from '@/components/ui/switch';
import { Skeleton } from '@/components/ui/skeleton';
import { useAdminSetting } from '@/hooks/useAdminSetting';
import { CLARITY_DEFAULTS, isClarityId, type ClarityConfig } from '@/lib/storeSettings';

/** Admin → Marketing → Microsoft Clarity: paste the project id, switch on, save. */
export default function ClaritySettings() {
  const { data, isLoading, save } = useAdminSetting<ClarityConfig>('clarity_config', CLARITY_DEFAULTS);
  const [form, setForm] = useState<ClarityConfig>(CLARITY_DEFAULTS);
  useEffect(() => { if (data) setForm(data); }, [data]);

  const id = form.project_id.trim();
  const idOk = id === '' || isClarityId(id);
  const onSave = () => {
    if (form.enabled && !isClarityId(id)) { toast.error('Enter the Clarity project ID first (letters and numbers, e.g. ab12cd34ef)'); return; }
    save.mutate({ enabled: form.enabled, project_id: id }, {
      onSuccess: () => toast.success(form.enabled ? 'Clarity is on for the storefront' : 'Clarity is off'),
      onError: (e: Error) => toast.error(e.message || 'Could not save'),
    });
  };

  if (isLoading) return <Skeleton className="h-64 w-full" />;
  return (
    <Card>
      <CardHeader>
        <CardTitle>Microsoft Clarity</CardTitle>
        <CardDescription>
          Visitor recordings, heatmaps and scroll depth for the storefront. It never runs on admin pages, follows the
          visitor's Analytics choice, and hides what customers type in forms.
        </CardDescription>
      </CardHeader>
      <CardContent className="space-y-5">
        <div className="flex items-center justify-between rounded-lg border p-4">
          <div>
            <p className="font-medium">Track the storefront with Clarity</p>
            <p className="text-sm text-muted-foreground">{form.enabled ? 'On — saved changes apply within a minute' : 'Off'}</p>
          </div>
          <Switch checked={form.enabled} onCheckedChange={(v) => setForm((f) => ({ ...f, enabled: v }))} aria-label="Clarity on or off" />
        </div>
        <div className="space-y-2">
          <Label htmlFor="clarity-id">Project ID</Label>
          <Input id="clarity-id" value={form.project_id} placeholder="e.g. ab12cd34ef" maxLength={20}
            onChange={(e) => setForm((f) => ({ ...f, project_id: e.target.value.trim() }))} aria-invalid={!idOk} />
          <p className={idOk ? 'text-xs text-muted-foreground' : 'text-xs text-destructive'}>
            {idOk ? 'In Clarity: Settings → Overview → Project ID (the short code in the tracking script).' : 'The ID is letters and numbers only, 6–20 characters.'}
          </p>
        </div>
        <div className="flex flex-wrap items-center justify-between gap-3">
          <a href="https://clarity.microsoft.com/" target="_blank" rel="noopener noreferrer" className="inline-flex items-center gap-1 text-sm text-primary hover:underline">
            Open Clarity <ExternalLink className="h-3.5 w-3.5" />
          </a>
          <Button onClick={onSave} disabled={save.isPending || !idOk} className="gap-2">
            {save.isPending ? <Loader2 className="h-4 w-4 animate-spin" /> : <Save className="h-4 w-4" />}Save
          </Button>
        </div>
      </CardContent>
    </Card>
  );
}
