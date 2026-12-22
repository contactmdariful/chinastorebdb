import { useEffect, useState } from 'react';
import { Loader2, Save } from 'lucide-react';
import { toast } from 'sonner';
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { Button } from '@/components/ui/button';
import { useQueryClient } from '@tanstack/react-query';
import { useAdminSetting } from '@/hooks/useAdminSetting';
import { FINANCE_DEFAULTS, type FinanceConfig } from '@/hooks/useFinance';

const FIELDS: { key: keyof FinanceConfig; label: string; hint: string; max: number }[] = [
  { key: 'cod_fee_percent', label: 'COD fee (%)', hint: 'Courier fee on cash collected', max: 10 },
  { key: 'estimate_inside_dhaka', label: 'Inside Dhaka (৳)', hint: 'Estimate until the real charge arrives', max: 1000 },
  { key: 'estimate_outside_dhaka', label: 'Outside Dhaka (৳)', hint: 'Estimate until the real charge arrives', max: 1000 },
];

/** COD fee and the courier-charge estimates used while an order's real charge is not known yet. */
export default function FinanceSettingsCard() {
  const client = useQueryClient();
  const { data, save } = useAdminSetting<FinanceConfig>('finance_config', FINANCE_DEFAULTS);
  const [form, setForm] = useState<Record<keyof FinanceConfig, string>>({ cod_fee_percent: '1', estimate_inside_dhaka: '155', estimate_outside_dhaka: '175' });
  useEffect(() => {
    if (data) setForm({ cod_fee_percent: String(data.cod_fee_percent), estimate_inside_dhaka: String(data.estimate_inside_dhaka), estimate_outside_dhaka: String(data.estimate_outside_dhaka) });
  }, [data]);

  const onSave = () => {
    const value = {} as FinanceConfig;
    for (const f of FIELDS) {
      const n = Number(form[f.key]);
      if (!Number.isFinite(n) || n < 0 || n > f.max) { toast.error(`${f.label}: enter 0–${f.max}`); return; }
      value[f.key] = n;
    }
    save.mutate(value, {
      onSuccess: () => { toast.success('Saved'); for (const k of ['finance-report', 'finance-trend', 'order-finance']) client.invalidateQueries({ queryKey: [k] }); },
      onError: (e: Error) => toast.error(e.message || 'Could not save'),
    });
  };

  return (
    <Card>
      <CardHeader className="pb-3">
        <CardTitle className="text-base">Courier fee settings</CardTitle>
        <CardDescription>The real charge from Steadfast always wins; estimates fill the gap until it arrives.</CardDescription>
      </CardHeader>
      <CardContent className="space-y-4">
        <div className="grid grid-cols-1 gap-3 sm:grid-cols-3">
          {FIELDS.map((f) => (
            <div key={f.key} className="space-y-1.5">
              <Label htmlFor={`fin-${f.key}`}>{f.label}</Label>
              <Input id={`fin-${f.key}`} inputMode="decimal" value={form[f.key]} onChange={(e) => setForm((s) => ({ ...s, [f.key]: e.target.value }))} />
              <p className="text-xs text-muted-foreground">{f.hint}</p>
            </div>
          ))}
        </div>
        <div className="flex justify-end">
          <Button onClick={onSave} disabled={save.isPending} className="gap-2">
            {save.isPending ? <Loader2 className="h-4 w-4 animate-spin" /> : <Save className="h-4 w-4" />}Save
          </Button>
        </div>
      </CardContent>
    </Card>
  );
}
