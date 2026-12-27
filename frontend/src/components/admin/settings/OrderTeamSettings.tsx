import { useEffect, useState } from 'react';
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { Switch } from '@/components/ui/switch';
import { Button } from '@/components/ui/button';
import { useToast } from '@/hooks/use-toast';
import { useAdminSetting } from '@/hooks/useAdminSetting';
import { ORDER_TEAM_DEFAULTS, ORDER_TEAM_SETTING_KEY, type OrderTeamSettings } from '@/lib/orderTeam';

const clamp = (v: string, lo: number, hi: number, fallback: number) => {
  const n = Math.round(Number(v));
  return Number.isFinite(n) ? Math.min(hi, Math.max(lo, n)) : fallback;
};

/** Rules for the order team: when a written note is compulsory, and the call-timer targets. */
export default function OrderTeamSettingsCard() {
  const { data, isLoading, save } = useAdminSetting<OrderTeamSettings>(ORDER_TEAM_SETTING_KEY, ORDER_TEAM_DEFAULTS);
  const { toast } = useToast();
  const [form, setForm] = useState<OrderTeamSettings>(ORDER_TEAM_DEFAULTS);
  useEffect(() => { if (data) setForm(data); }, [data]);
  const set = <K extends keyof OrderTeamSettings>(k: K, v: OrderTeamSettings[K]) => setForm((f) => ({ ...f, [k]: v }));
  const onSave = () => {
    const value: OrderTeamSettings = {
      ...form,
      minNoteChars: clamp(String(form.minNoteChars), 1, 100, 5),
      slaCallMinutes: clamp(String(form.slaCallMinutes), 1, 720, 15),
      slaAlertMinutes: clamp(String(form.slaAlertMinutes), 1, 1440, 30),
    };
    if (value.slaAlertMinutes < value.slaCallMinutes) value.slaAlertMinutes = value.slaCallMinutes;
    save.mutate(value, {
      onSuccess: () => toast({ title: 'Order team settings saved' }),
      onError: (e) => toast({ title: 'Not saved', description: (e as Error).message, variant: 'destructive' }),
    });
  };
  const toggles: { key: 'requireNoteOnLeave' | 'requireNoteOnCancel' | 'requireNoteOnBack'; label: string; hint: string }[] = [
    { key: 'requireNoteOnLeave', label: 'Note before leaving a Pending order', hint: 'Staff who open a Pending order and leave without a note, a call result or a status change are asked what happened. Managers can skip.' },
    { key: 'requireNoteOnCancel', label: 'Note when cancelling', hint: 'The cancel reason alone is not enough: a few words about what the customer said are required.' },
    { key: 'requireNoteOnBack', label: 'Note when moving an order backwards', hint: 'Undo delivery and "Back to New" ask why first.' },
  ];
  return (
    <Card>
      <CardHeader>
        <CardTitle>Order team</CardTitle>
        <CardDescription>Notes, call timer and assignment rules for the people who handle orders.</CardDescription>
      </CardHeader>
      <CardContent className="space-y-5">
        {toggles.map((t) => (
          <div key={t.key} className="flex items-start justify-between gap-4">
            <div><Label htmlFor={`ot-${t.key}`}>{t.label}</Label><p className="text-sm text-muted-foreground">{t.hint}</p></div>
            <Switch id={`ot-${t.key}`} checked={form[t.key]} onCheckedChange={(v) => set(t.key, v)} disabled={isLoading} />
          </div>
        ))}
        <div className="grid gap-4 sm:grid-cols-3">
          <div className="space-y-1.5"><Label htmlFor="ot-min">Shortest note (characters)</Label><Input id="ot-min" inputMode="numeric" value={form.minNoteChars} onChange={(e) => set('minNoteChars', Number(e.target.value.replace(/\D/g, '')) || 0)} /></div>
          <div className="space-y-1.5"><Label htmlFor="ot-call">Call a new order within (minutes)</Label><Input id="ot-call" inputMode="numeric" value={form.slaCallMinutes} onChange={(e) => set('slaCallMinutes', Number(e.target.value.replace(/\D/g, '')) || 0)} /></div>
          <div className="space-y-1.5"><Label htmlFor="ot-alert">Mark as late after (minutes)</Label><Input id="ot-alert" inputMode="numeric" value={form.slaAlertMinutes} onChange={(e) => set('slaAlertMinutes', Number(e.target.value.replace(/\D/g, '')) || 0)} /></div>
        </div>
        <p className="text-sm text-muted-foreground">The timer runs only on new Pending orders nobody has called or noted yet, for the first 24 hours.</p>
        <Button onClick={onSave} disabled={save.isPending || isLoading}>{save.isPending ? 'Saving…' : 'Save'}</Button>
      </CardContent>
    </Card>
  );
}
