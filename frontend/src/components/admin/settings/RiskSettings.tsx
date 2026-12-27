import { useEffect, useState } from 'react';
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { Switch } from '@/components/ui/switch';
import { Button } from '@/components/ui/button';
import { Skeleton } from '@/components/ui/skeleton';
import { useToast } from '@/hooks/use-toast';
import { useRiskRules, useSaveRiskRules, type RiskRules } from '@/lib/orderRisk';

const num = (v: string) => Number(v.replace(/\D/g, '')) || 0;

/** Thresholds for the risk advice shown to staff on orders. It never blocks or changes an order. */
export default function RiskSettings() {
  const { data, isLoading, error } = useRiskRules();
  const save = useSaveRiskRules();
  const { toast } = useToast();
  const [form, setForm] = useState<RiskRules | null>(null);
  useEffect(() => { if (data) setForm(data); }, [data]);
  if (isLoading || !form) return error ? <p className="text-sm text-red-600">Could not load: {(error as Error).message}</p> : <Skeleton className="h-48 w-full" />;
  const set = <K extends keyof RiskRules>(k: K, v: RiskRules[K]) => setForm((f) => (f ? { ...f, [k]: v } : f));
  const field = (k: keyof Omit<RiskRules, 'enabled'>, label: string, hint: string) => (
    <div className="space-y-1.5"><Label htmlFor={`rk-${k}`}>{label}</Label>
      <Input id={`rk-${k}`} inputMode="numeric" value={form[k]} onChange={(e) => set(k, num(e.target.value))} />
      <p className="text-xs text-muted-foreground">{hint}</p></div>
  );
  return (
    <Card>
      <CardHeader>
        <CardTitle>Risk advice</CardTitle>
        <CardDescription>Orders get a green, yellow or red advice for your team, with the reasons and what to do (confirm by call, take an advance). Customers never see it and no order is blocked or changed by it.</CardDescription>
      </CardHeader>
      <CardContent className="space-y-5">
        <div className="flex items-start justify-between gap-4">
          <div><Label htmlFor="rk-enabled">Show risk advice</Label><p className="text-sm text-muted-foreground">Badges in the Orders list and a panel on each order.</p></div>
          <Switch id="rk-enabled" checked={form.enabled} onCheckedChange={(v) => set('enabled', v)} />
        </div>
        <div className="grid gap-4 sm:grid-cols-2">
          {field('failed_red', 'Red after earlier failed orders', 'Cancelled or returned orders before this one (1 earlier failure is yellow).')}
          {field('success_red_pct', 'Red below delivery rate (%)', 'Share of earlier finished orders that were delivered.')}
          {field('courier_red_below', 'Red below courier score', 'Saved courier record (0-100) of this phone number.')}
          {field('courier_yellow_below', 'Yellow below courier score', 'Must not be lower than the red score.')}
          {field('duplicate_hours', 'Repeat order window (hours)', 'Another live order from the same number inside this time is yellow.')}
          {field('big_first_order', 'Big first order from (৳)', 'A new customer ordering this much or more is yellow. 0 turns it off.')}
          {field('short_address', 'Short address under (characters)', 'Spaces are not counted. 0 turns it off.')}
        </div>
        <Button disabled={save.isPending} onClick={() => save.mutate(form, {
          onSuccess: () => toast({ title: 'Risk rules saved' }),
          onError: (e) => toast({ title: 'Not saved', description: (e as Error).message, variant: 'destructive' }),
        })}>Save</Button>
      </CardContent>
    </Card>
  );
}
