import { useState } from 'react';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { Copy, Loader2, Pencil, Plus } from 'lucide-react';
import { toast } from 'sonner';
import AdminLayout from '@/components/admin/AdminLayout';
import { supabase } from '@/integrations/supabase/client';
import { Button } from '@/components/ui/button';
import { Card, CardContent } from '@/components/ui/card';
import { Dialog, DialogContent, DialogFooter, DialogHeader, DialogTitle } from '@/components/ui/dialog';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { Switch } from '@/components/ui/switch';
import { Textarea } from '@/components/ui/textarea';
import { Badge } from '@/components/ui/badge';
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@/components/ui/select';
import { getPublicOrigin } from '@/lib/utils';

interface Coupon {
  id: string; code: string; discount_type: 'percent' | 'fixed'; value: number; min_subtotal: number | null; max_discount: number | null;
  starts_at: string | null; ends_at: string | null; usage_limit: number | null; used_count: number; is_active: boolean; note: string | null; orders: number;
  first_order_only: boolean; per_customer_limit: number | null; customer_phone: string | null;
}
type Form = { id?: string; code: string; discount_type: 'percent' | 'fixed'; value: string; min_subtotal: string; max_discount: string; starts_at: string; ends_at: string; usage_limit: string; is_active: boolean; note: string;
  first_order_only: boolean; per_customer_limit: string; customer_phone: string };
const empty: Form = { code: '', discount_type: 'percent', value: '', min_subtotal: '', max_discount: '', starts_at: '', ends_at: '', usage_limit: '', is_active: true, note: '', first_order_only: false, per_customer_limit: '', customer_phone: '' };
// datetime-local works in local (Dhaka) time; the server stores UTC.
const toLocal = (iso: string | null) => (iso ? new Date(new Date(iso).getTime() + 6 * 3600_000).toISOString().slice(0, 16) : '');
const fromLocal = (v: string) => (v ? `${v}:00+06:00` : null);

/** Coupons for ad links: chinastorebdb.com/product/…?coupon=CODE applies the code at checkout. */
export default function Coupons() {
  const qc = useQueryClient();
  const [form, setForm] = useState<Form | null>(null);
  const { data: coupons = [], isLoading } = useQuery({
    queryKey: ['admin-coupons'],
    queryFn: async () => {
      const { data, error } = await supabase.rpc('admin_coupons' as never);
      if (error) throw error;
      return (data || []) as Coupon[];
    },
  });
  const save = useMutation({
    mutationFn: async (f: Form) => {
      const { error } = await supabase.rpc('admin_coupon_save' as never, {
        _id: f.id ?? null, _code: f.code, _discount_type: f.discount_type, _value: Number(f.value), _min_subtotal: f.min_subtotal || null,
        _max_discount: f.max_discount || null, _starts_at: fromLocal(f.starts_at), _ends_at: fromLocal(f.ends_at), _usage_limit: f.usage_limit || null,
        _is_active: f.is_active, _note: f.note || null,
        _first_order_only: f.first_order_only, _per_customer_limit: f.per_customer_limit || null, _customer_phone: f.customer_phone || null,
      } as never);
      if (error) throw error;
    },
    onSuccess: () => { toast.success('Coupon saved'); setForm(null); qc.invalidateQueries({ queryKey: ['admin-coupons'] }); },
    onError: (e: Error) => toast.error(e.message),
  });
  const edit = (c: Coupon) => setForm({ id: c.id, code: c.code, discount_type: c.discount_type, value: String(c.value), min_subtotal: c.min_subtotal?.toString() ?? '',
    max_discount: c.max_discount?.toString() ?? '', starts_at: toLocal(c.starts_at), ends_at: toLocal(c.ends_at), usage_limit: c.usage_limit?.toString() ?? '', is_active: c.is_active, note: c.note ?? '',
    first_order_only: c.first_order_only, per_customer_limit: c.per_customer_limit?.toString() ?? '', customer_phone: c.customer_phone ? `0${c.customer_phone.replace(/^880/, '')}` : '' });
  const link = (code: string) => `${getPublicOrigin()}/?coupon=${code}`;

  return (
    <AdminLayout>
      <div className="space-y-6">
        <div className="flex flex-wrap items-start justify-between gap-3">
          <div>
            <h1 className="text-2xl font-bold">Coupons</h1>
            <p className="text-muted-foreground">Add <code className="rounded bg-muted px-1">?coupon=CODE</code> to any product link in an ad or message; checkout takes the discount off the items.</p>
          </div>
          <Button onClick={() => setForm({ ...empty })}><Plus className="mr-2 h-4 w-4" />New coupon</Button>
        </div>

        {isLoading ? <Loader2 className="h-6 w-6 animate-spin" /> : coupons.length === 0 ? (
          <Card><CardContent className="p-8 text-center text-muted-foreground">No coupons yet.</CardContent></Card>
        ) : (
          <div className="grid grid-cols-1 gap-3">
            {coupons.map((c) => (
              <Card key={c.id}>
                <CardContent className="flex flex-wrap items-center gap-x-6 gap-y-2 p-4">
                  <div className="min-w-[9rem]">
                    <p className="font-mono text-lg font-bold">{c.code}</p>
                    <Badge variant={c.is_active ? 'default' : 'secondary'}>{c.is_active ? 'Active' : 'Off'}</Badge>
                  </div>
                  <div className="text-sm">
                    <p className="font-semibold">{c.discount_type === 'percent' ? `${c.value}% off` : `৳${c.value} off`}{c.max_discount ? ` (max ৳${c.max_discount})` : ''}</p>
                    {(c.first_order_only || c.per_customer_limit || c.customer_phone) && (
                      <p className="flex flex-wrap gap-1 py-0.5">
                        {c.first_order_only && <Badge variant="outline">First order only</Badge>}
                        {c.per_customer_limit ? <Badge variant="outline">{c.per_customer_limit} per customer</Badge> : null}
                        {c.customer_phone && <Badge variant="outline">Only {`0${c.customer_phone.replace(/^880/, '')}`}</Badge>}
                      </p>
                    )}
                    <p className="text-muted-foreground">{c.min_subtotal ? `Min ৳${c.min_subtotal} · ` : ''}{c.ends_at ? `Until ${new Date(c.ends_at).toLocaleString('en-GB', { dateStyle: 'medium', timeStyle: 'short' })}` : 'No end date'}</p>
                  </div>
                  <div className="text-sm">
                    <p><span className="font-semibold">{c.used_count}</span>{c.usage_limit ? ` / ${c.usage_limit}` : ''} used</p>
                    <p className="text-muted-foreground">{c.orders} orders</p>
                  </div>
                  <div className="ml-auto flex gap-2">
                    <Button variant="outline" size="sm" onClick={() => { void navigator.clipboard?.writeText(link(c.code)); toast.success('Link copied'); }}><Copy className="mr-1 h-4 w-4" />Link</Button>
                    <Button variant="outline" size="sm" onClick={() => edit(c)} aria-label={`Edit ${c.code}`}><Pencil className="mr-1 h-4 w-4" />Edit</Button>
                  </div>
                </CardContent>
              </Card>
            ))}
          </div>
        )}
      </div>

      <Dialog open={!!form} onOpenChange={(o) => !o && setForm(null)}>
        <DialogContent className="max-h-[calc(100dvh-24px)] overflow-y-auto sm:max-w-lg">
          <DialogHeader><DialogTitle>{form?.id ? 'Edit coupon' : 'New coupon'}</DialogTitle></DialogHeader>
          {form && (
            <div className="space-y-3">
              <div className="grid grid-cols-2 gap-3">
                <div className="space-y-1.5">
                  <Label htmlFor="cp-code">Code</Label>
                  <Input id="cp-code" value={form.code} maxLength={40} placeholder="EID10" onChange={(e) => setForm({ ...form, code: e.target.value.toUpperCase().replace(/[^A-Z0-9_-]/g, '') })} />
                </div>
                <div className="space-y-1.5">
                  <Label>Type</Label>
                  <Select value={form.discount_type} onValueChange={(v) => setForm({ ...form, discount_type: v as Form['discount_type'] })}>
                    <SelectTrigger aria-label="Discount type"><SelectValue /></SelectTrigger>
                    <SelectContent><SelectItem value="percent">Percent</SelectItem><SelectItem value="fixed">Taka</SelectItem></SelectContent>
                  </Select>
                </div>
                <div className="space-y-1.5">
                  <Label htmlFor="cp-value">{form.discount_type === 'percent' ? 'Percent off' : 'Taka off'}</Label>
                  <Input id="cp-value" type="number" min={1} value={form.value} onChange={(e) => setForm({ ...form, value: e.target.value })} />
                </div>
                <div className="space-y-1.5">
                  <Label htmlFor="cp-max">Max discount ৳ (optional)</Label>
                  <Input id="cp-max" type="number" min={1} value={form.max_discount} onChange={(e) => setForm({ ...form, max_discount: e.target.value })} />
                </div>
                <div className="space-y-1.5">
                  <Label htmlFor="cp-min">Min order ৳ (optional)</Label>
                  <Input id="cp-min" type="number" min={1} value={form.min_subtotal} onChange={(e) => setForm({ ...form, min_subtotal: e.target.value })} />
                </div>
                <div className="space-y-1.5">
                  <Label htmlFor="cp-limit">Use limit (optional)</Label>
                  <Input id="cp-limit" type="number" min={1} value={form.usage_limit} onChange={(e) => setForm({ ...form, usage_limit: e.target.value })} />
                </div>
                <div className="space-y-1.5">
                  <Label htmlFor="cp-start">Starts (optional)</Label>
                  <Input id="cp-start" type="datetime-local" value={form.starts_at} onChange={(e) => setForm({ ...form, starts_at: e.target.value })} />
                </div>
                <div className="space-y-1.5">
                  <Label htmlFor="cp-end">Ends (optional)</Label>
                  <Input id="cp-end" type="datetime-local" value={form.ends_at} onChange={(e) => setForm({ ...form, ends_at: e.target.value })} />
                </div>
              </div>
              <div className="grid grid-cols-2 gap-3">
                <div className="space-y-1.5">
                  <Label htmlFor="cp-per">Uses per customer (optional)</Label>
                  <Input id="cp-per" type="number" min={1} value={form.per_customer_limit} onChange={(e) => setForm({ ...form, per_customer_limit: e.target.value })} />
                </div>
                <div className="space-y-1.5">
                  <Label htmlFor="cp-phone">Only for this phone (optional)</Label>
                  <Input id="cp-phone" inputMode="tel" placeholder="01712345678" value={form.customer_phone} onChange={(e) => setForm({ ...form, customer_phone: e.target.value })} />
                </div>
              </div>
              <div className="flex items-center gap-2"><Switch id="cp-first" checked={form.first_order_only} onCheckedChange={(v) => setForm({ ...form, first_order_only: v })} /><Label htmlFor="cp-first">First order only (customer has no earlier order)</Label></div>
              <p className="text-xs text-muted-foreground">Customer rules are checked with the phone number typed at checkout, so the discount appears once the phone is entered.</p>
              <div className="space-y-1.5">
                <Label htmlFor="cp-note">Note (staff only)</Label>
                <Textarea id="cp-note" rows={2} value={form.note} onChange={(e) => setForm({ ...form, note: e.target.value })} />
              </div>
              <div className="flex items-center gap-2"><Switch id="cp-active" checked={form.is_active} onCheckedChange={(v) => setForm({ ...form, is_active: v })} /><Label htmlFor="cp-active">Active</Label></div>
            </div>
          )}
          <DialogFooter>
            <Button variant="outline" onClick={() => setForm(null)}>Cancel</Button>
            <Button disabled={save.isPending || !form?.code || !(Number(form?.value) > 0)} onClick={() => form && save.mutate(form)}>
              {save.isPending && <Loader2 className="mr-2 h-4 w-4 animate-spin" />}Save coupon
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </AdminLayout>
  );
}
