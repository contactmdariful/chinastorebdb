import { useEffect, useState } from 'react';
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { Switch } from '@/components/ui/switch';
import { Button } from '@/components/ui/button';
import { Textarea } from '@/components/ui/textarea';
import { Skeleton } from '@/components/ui/skeleton';
import { useToast } from '@/hooks/use-toast';
import { useRecoveryConfig, useSaveRecoveryConfig, type RecoveryConfig } from '@/hooks/useRecovery';

const VARIABLES = ['{{name}}', '{{items}}', '{{total}}', '{{product_link}}', '{{site_name}}', '{{phone_local}}'];
const num = (v: string) => Number(v.replace(/\D/g, '')) || 0;
const delayLabel = (m: number) => (m < 60 ? `${m} minutes` : m % 60 === 0 && m >= 120 ? `${m / 60} hours` : `${Math.round(m / 6) / 10} hours`);

/** Reminder messages to customers who typed a phone number at checkout and left. Off until switched on here. */
export default function RecoverySettings() {
  const { data, isLoading, error } = useRecoveryConfig();
  const save = useSaveRecoveryConfig();
  const { toast } = useToast();
  const [form, setForm] = useState<RecoveryConfig | null>(null);
  useEffect(() => { if (data) setForm(data); }, [data]);
  if (isLoading || !form) return error ? <p className="text-sm text-red-600">Could not load: {(error as Error).message}</p> : <Skeleton className="h-64 w-full" />;
  const set = <K extends keyof RecoveryConfig>(k: K, v: RecoveryConfig[K]) => setForm((f) => (f ? { ...f, [k]: v } : f));
  const step = (key: string, patch: Partial<RecoveryConfig['steps'][string]>) => setForm((f) => (f ? { ...f, steps: { ...f.steps, [key]: { ...f.steps[key], ...patch } } } : f));
  const onSave = () => save.mutate(form, {
    onSuccess: () => toast({ title: 'Recovery settings saved' }),
    onError: (e) => toast({ title: 'Not saved', description: (e as Error).message, variant: 'destructive' }),
  });
  return (
    <div className="space-y-4">
      <Card>
        <CardHeader>
          <CardTitle>Recovery messages</CardTitle>
          <CardDescription>
            Customers who typed a phone number at checkout and left get a short reminder. WhatsApp messages go through your connected WhatsApp number (Settings → WhatsApp); SMS uses your SMS provider and costs money per message.
          </CardDescription>
        </CardHeader>
        <CardContent className="space-y-5">
          <div className="flex items-start justify-between gap-4">
            <div><Label htmlFor="rc-enabled">Send recovery messages</Label>
              <p className="text-sm text-muted-foreground">Off by default. Nothing is sent to a customer your team has already called or noted, who ordered since, whose number is blocked or has a very poor courier record, or who was already messaged for another cart recently.</p></div>
            <Switch id="rc-enabled" checked={form.enabled} onCheckedChange={(v) => set('enabled', v)} />
          </div>
          <div className="grid gap-4 sm:grid-cols-3">
            <div className="space-y-1.5"><Label htmlFor="rc-qf">No messages from (hour, Dhaka)</Label><Input id="rc-qf" inputMode="numeric" value={form.quiet_from} onChange={(e) => set('quiet_from', Math.min(23, num(e.target.value)))} /></div>
            <div className="space-y-1.5"><Label htmlFor="rc-qt">…until (hour, Dhaka)</Label><Input id="rc-qt" inputMode="numeric" value={form.quiet_to} onChange={(e) => set('quiet_to', Math.min(23, num(e.target.value)))} /></div>
            <div className="space-y-1.5"><Label htmlFor="rc-age">Stop after (hours)</Label><Input id="rc-age" inputMode="numeric" value={form.max_age_hours} onChange={(e) => set('max_age_hours', num(e.target.value))} /></div>
            <div className="space-y-1.5"><Label htmlFor="rc-cd">Same number again after (days)</Label><Input id="rc-cd" inputMode="numeric" value={form.cooldown_days} onChange={(e) => set('cooldown_days', num(e.target.value))} /></div>
            <div className="space-y-1.5"><Label htmlFor="rc-risk">Skip courier risk above (0-100)</Label><Input id="rc-risk" inputMode="numeric" value={form.max_risk} onChange={(e) => set('max_risk', Math.min(100, num(e.target.value)))} /></div>
            <div className="space-y-1.5"><Label htmlFor="rc-sms">SMS per day (limit)</Label><Input id="rc-sms" inputMode="numeric" value={form.sms_daily_limit} onChange={(e) => set('sms_daily_limit', num(e.target.value))} /></div>
          </div>
          <p className="text-xs text-muted-foreground">Messages are never sent between the two hours above (they wait until morning). The WhatsApp daily limit in Settings → WhatsApp also applies.</p>
        </CardContent>
      </Card>
      {Object.entries(form.steps).map(([key, s]) => (
        <Card key={key}>
          <CardHeader className="pb-3">
            <div className="flex items-start justify-between gap-3">
              <div><CardTitle className="text-base">{s.label}</CardTitle>
                <CardDescription>{s.channel === 'sms' ? 'SMS' : 'WhatsApp'} · sent {delayLabel(s.delay_minutes)} after the checkout was left</CardDescription></div>
              <Switch aria-label={`${s.label} on`} checked={s.on} onCheckedChange={(v) => step(key, { on: v })} />
            </div>
          </CardHeader>
          <CardContent className="space-y-3">
            <div className="max-w-[12rem] space-y-1.5"><Label htmlFor={`rc-d-${key}`}>Send after (minutes)</Label>
              <Input id={`rc-d-${key}`} inputMode="numeric" value={s.delay_minutes} onChange={(e) => step(key, { delay_minutes: num(e.target.value) })} /></div>
            <div className="space-y-1.5"><Label htmlFor={`rc-b-${key}`}>Message</Label>
              <Textarea id={`rc-b-${key}`} rows={s.channel === 'sms' ? 3 : 6} maxLength={1000} value={s.body} onChange={(e) => step(key, { body: e.target.value })} />
              {s.channel === 'sms' && <p className="text-xs text-muted-foreground">{s.body.length} characters. Bangla SMS is split every 70 characters, and every part is charged.</p>}
            </div>
            <div className="flex flex-wrap items-center gap-2">
              <span className="text-xs text-muted-foreground">Variables: {VARIABLES.join('  ')}</span>
              <Button type="button" size="sm" variant="ghost" onClick={() => step(key, { body: s.default_body })}>Use default text</Button>
            </div>
          </CardContent>
        </Card>
      ))}
      <Button onClick={onSave} disabled={save.isPending}>{save.isPending ? 'Saving…' : 'Save'}</Button>
    </div>
  );
}
