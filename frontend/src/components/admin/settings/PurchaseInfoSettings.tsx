import { useEffect, useState } from 'react';
import { Loader2, Save } from 'lucide-react';
import { toast } from 'sonner';
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { Textarea } from '@/components/ui/textarea';
import { Button } from '@/components/ui/button';
import { Switch } from '@/components/ui/switch';
import { Skeleton } from '@/components/ui/skeleton';
import { useAdminSetting } from '@/hooks/useAdminSetting';
import { PURCHASE_INFO_DEFAULTS, type PurchaseInfo } from '@/lib/storeSettings';

/**
 * Admin → Settings → Delivery & Guarantee: the promises shown on every product page.
 * Delivery charges themselves come from Shipping; each product's own warranty is in the product editor.
 */
export default function PurchaseInfoSettings() {
  const { data, isLoading, save } = useAdminSetting<PurchaseInfo>('purchase_info', PURCHASE_INFO_DEFAULTS);
  const [form, setForm] = useState<PurchaseInfo>(PURCHASE_INFO_DEFAULTS);
  useEffect(() => { if (data) setForm(data); }, [data]);
  const set = <K extends keyof PurchaseInfo>(k: K, v: PurchaseInfo[K]) => setForm((f) => ({ ...f, [k]: v }));

  if (isLoading) return <Skeleton className="h-80 w-full" />;
  return (
    <Card>
      <CardHeader>
        <CardTitle>Delivery & Guarantee</CardTitle>
        <CardDescription>Shown on every product page under the price and in the questions section. Only write what is true; an empty line is hidden.</CardDescription>
      </CardHeader>
      <CardContent className="space-y-5 font-bangla">
        {([
          ['cash_on_delivery', 'ক্যাশ অন ডেলিভারি', 'পণ্য হাতে পেয়ে টাকা দেবেন'],
          ['check_before_pay', 'দেখে নিয়ে টাকা', 'ডেলিভারিম্যানের সামনে পণ্য দেখে তারপর টাকা দেবেন'],
        ] as const).map(([k, label, hint]) => (
          <div key={k} className="flex items-center justify-between gap-4 rounded-lg border p-3">
            <div><p className="font-medium">{label}</p><p className="text-sm text-muted-foreground">{hint}</p></div>
            <Switch checked={form[k]} onCheckedChange={(v) => set(k, v)} aria-label={label} />
          </div>
        ))}
        <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
          <div className="space-y-1.5">
            <Label htmlFor="pi-dhaka">ডেলিভারি সময় — ঢাকার ভিতরে</Label>
            <Input id="pi-dhaka" value={form.delivery_days_dhaka} maxLength={40} onChange={(e) => set('delivery_days_dhaka', e.target.value)} placeholder="১–২ দিন" />
          </div>
          <div className="space-y-1.5">
            <Label htmlFor="pi-outside">ডেলিভারি সময় — ঢাকার বাইরে</Label>
            <Input id="pi-outside" value={form.delivery_days_outside} maxLength={40} onChange={(e) => set('delivery_days_outside', e.target.value)} placeholder="২–৩ দিন" />
          </div>
        </div>
        <div className="space-y-1.5">
          <Label htmlFor="pi-return">ফেরত ও বদলের নিয়ম</Label>
          <Textarea id="pi-return" rows={3} maxLength={400} value={form.return_policy} onChange={(e) => set('return_policy', e.target.value)} />
        </div>
        <p className="text-xs text-muted-foreground">Delivery charges come from Settings → Shipping, or "free" for products marked free delivery.</p>
        <div className="flex justify-end">
          <Button className="gap-2" disabled={save.isPending} onClick={() => save.mutate({
            ...form, delivery_days_dhaka: form.delivery_days_dhaka.trim(), delivery_days_outside: form.delivery_days_outside.trim(), return_policy: form.return_policy.trim(),
          }, { onSuccess: () => toast.success('Saved'), onError: (e: Error) => toast.error(e.message || 'Could not save') })}>
            {save.isPending ? <Loader2 className="h-4 w-4 animate-spin" /> : <Save className="h-4 w-4" />}Save
          </Button>
        </div>
      </CardContent>
    </Card>
  );
}
