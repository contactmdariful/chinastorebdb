import { useState } from 'react';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { Loader2, Pencil, Plus, Trash2 } from 'lucide-react';
import { toast } from 'sonner';
import AdminLayout from '@/components/admin/AdminLayout';
import { supabase } from '@/integrations/supabase/client';
import { Button } from '@/components/ui/button';
import { Card, CardContent } from '@/components/ui/card';
import { Dialog, DialogContent, DialogFooter, DialogHeader, DialogTitle } from '@/components/ui/dialog';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { Switch } from '@/components/ui/switch';
import { Badge } from '@/components/ui/badge';
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@/components/ui/select';
import { describeOffer, type AdminOffer } from '@/lib/offers';

type TierForm = { min: string; kind: 'percent' | 'amount'; value: string };
type Form = {
  id?: string; name: string; type: AdminOffer['type']; tiers: TierForm[]; max_discount: string; min: string; zone: 'all' | 'inside_dhaka' | 'outside_dhaka';
  product_id: string; price: string; headline: string;
  buy_product_id: string; buy_qty: string; get_product_id: string; get_qty: string; percent: string; bundle: { product_id: string; qty: string }[];
  is_active: boolean; stack_coupon: boolean; priority: string; starts_at: string; ends_at: string;
};
const emptyTier: TierForm = { min: '', kind: 'percent', value: '' };
const empty: Form = { name: '', type: 'cart_discount', tiers: [{ ...emptyTier }], max_discount: '', min: '', zone: 'all', product_id: '', price: '', headline: '', buy_product_id: '', buy_qty: '1', get_product_id: '', get_qty: '1', percent: '100', bundle: [{ product_id: '', qty: '1' }, { product_id: '', qty: '1' }], is_active: true, stack_coupon: false, priority: '0', starts_at: '', ends_at: '' };
// datetime-local works in local (Dhaka) time; the server stores UTC.
const toLocal = (iso: string | null) => (iso ? new Date(new Date(iso).getTime() + 6 * 3600_000).toISOString().slice(0, 16) : '');
const fromLocal = (v: string) => (v ? `${v}:00+06:00` : null);
const taka = (n: number | null | undefined) => (n == null ? '–' : `৳${Math.round(n).toLocaleString('en-US')}`);

/** Offer rules: a discount that grows with the cart, and free delivery from an amount. Prices are decided by the server. */
export default function Offers() {
  const qc = useQueryClient();
  const [form, setForm] = useState<Form | null>(null);
  const { data, isLoading } = useQuery({
    queryKey: ['admin-offers'],
    queryFn: async () => {
      const { data, error } = await supabase.rpc('admin_offers' as never, { _days: 30 } as never);
      if (error) throw error;
      return data as { days: number; baseline_aov: number | null; offers: AdminOffer[] };
    },
  });
  const offers = data?.offers ?? [];
  // Active products for the add-on picker; only needed once the form is open.
  const { data: products = [] } = useQuery({
    queryKey: ['admin-offer-products'],
    enabled: (!!form && form.type !== 'cart_discount' && form.type !== 'free_shipping') || offers.some((o) => o.type !== 'cart_discount' && o.type !== 'free_shipping'),
    queryFn: async () => {
      const { data, error } = await supabase.from('products').select('id, name_en, price').eq('is_active', true).order('name_en').limit(500);
      if (error) throw error;
      return (data ?? []) as { id: string; name_en: string; price: number }[];
    },
  });
  const productName = (id?: string) => products.find((p) => p.id === id)?.name_en;
  const productSelect = (value: string, onChange: (v: string) => void, label: string) => (
    <Select value={value} onValueChange={onChange}>
      <SelectTrigger aria-label={label}><SelectValue placeholder="Choose a product" /></SelectTrigger>
      <SelectContent>{products.map((p) => <SelectItem key={p.id} value={p.id}>{p.name_en} (৳{Math.round(p.price)})</SelectItem>)}</SelectContent>
    </Select>
  );
  const save = useMutation({
    mutationFn: async (f: Form) => {
      const config = f.type === 'buy_x_get_y'
        ? { buy_product_id: f.buy_product_id, buy_qty: Number(f.buy_qty), get_product_id: f.get_product_id, get_qty: Number(f.get_qty), percent: Number(f.percent) }
        : f.type === 'bundle'
        ? { items: f.bundle.filter((r) => r.product_id).map((r) => ({ product_id: r.product_id, qty: Number(r.qty) })), price: Number(f.price) }
        : f.type === 'order_bump'
        ? { product_id: f.product_id, price: Number(f.price), min: f.min ? Number(f.min) : 0, headline: f.headline }
        : f.type === 'free_shipping'
        ? { min: Number(f.min), zone: f.zone }
        : { tiers: f.tiers.map((t) => ({ min: Number(t.min), kind: t.kind, value: Number(t.value) })), max_discount: f.max_discount ? Number(f.max_discount) : null };
      const { error } = await supabase.rpc('admin_offer_save' as never, {
        _id: f.id ?? null, _name: f.name, _type: f.type, _config: config, _is_active: f.is_active, _stack_coupon: f.stack_coupon,
        _priority: Number(f.priority) || 0, _starts_at: fromLocal(f.starts_at), _ends_at: fromLocal(f.ends_at),
      } as never);
      if (error) throw error;
    },
    onSuccess: () => { toast.success('Offer saved'); setForm(null); qc.invalidateQueries({ queryKey: ['admin-offers'] }); },
    onError: (e: Error) => toast.error(e.message),
  });
  const toggle = (o: AdminOffer) => save.mutate(fromOffer({ ...o, is_active: !o.is_active }));
  const fromOffer = (o: AdminOffer): Form => ({
    id: o.id, name: o.name, type: o.type, is_active: o.is_active, stack_coupon: o.stack_coupon, priority: String(o.priority), starts_at: toLocal(o.starts_at), ends_at: toLocal(o.ends_at),
    tiers: o.type === 'cart_discount' ? (o.config.tiers ?? []).map((t) => ({ min: String(t.min), kind: t.kind, value: String(t.value) })) : [{ ...emptyTier }],
    max_discount: o.config.max_discount ? String(o.config.max_discount) : '', min: o.config.min ? String(o.config.min) : '', zone: o.config.zone ?? 'all',
    product_id: o.config.product_id ?? '', price: o.config.price ? String(o.config.price) : '', headline: o.config.headline ?? '',
    buy_product_id: o.config.buy_product_id ?? '', buy_qty: String(o.config.buy_qty ?? 1), get_product_id: o.config.get_product_id ?? '', get_qty: String(o.config.get_qty ?? 1), percent: String(o.config.percent ?? 100),
    bundle: o.type === 'bundle' && o.config.items?.length ? o.config.items.map((r) => ({ product_id: r.product_id, qty: String(r.qty) })) : [{ product_id: '', qty: '1' }, { product_id: '', qty: '1' }],
  });
  const setTier = (i: number, patch: Partial<TierForm>) => form && setForm({ ...form, tiers: form.tiers.map((t, j) => (j === i ? { ...t, ...patch } : t)) });
  const valid = !!form && form.name.trim().length >= 2 && (form.type === 'buy_x_get_y' ? !!form.buy_product_id && !!form.get_product_id && Number(form.buy_qty) >= 1 && Number(form.get_qty) >= 1 && Number(form.percent) > 0 && Number(form.percent) <= 100 : form.type === 'bundle' ? form.bundle.filter((r) => r.product_id).length >= 1 && form.bundle.filter((r) => r.product_id).reduce((n, r) => n + Number(r.qty || 0), 0) >= 2 && Number(form.price) > 0 : form.type === 'order_bump' ? !!form.product_id && Number(form.price) > 0 : form.type === 'free_shipping' ? Number(form.min) > 0 : form.tiers.length > 0 && form.tiers.every((t) => Number(t.min) > 0 && Number(t.value) > 0));

  return (
    <AdminLayout>
      <div className="space-y-6">
        <div className="flex flex-wrap items-start justify-between gap-3">
          <div>
            <h1 className="text-2xl font-bold">Offers</h1>
            <p className="text-muted-foreground">Automatic offers at checkout: a bigger discount for a bigger cart, free delivery from an amount, and a tick-box add-on product. Customers see the saving and a progress line ("৳300 more for free delivery"). The server works out the price when the order is placed.</p>
          </div>
          <Button onClick={() => setForm({ ...empty, tiers: [{ ...emptyTier }] })}><Plus className="mr-2 h-4 w-4" />New offer</Button>
        </div>

        {isLoading ? <Loader2 className="h-6 w-6 animate-spin" /> : offers.length === 0 ? (
          <Card><CardContent className="p-8 text-center text-muted-foreground">No offers yet. Orders are priced as before until you add one.</CardContent></Card>
        ) : (
          <div className="grid gap-3">
            {offers.map((o) => (
              <Card key={o.id}>
                <CardContent className="flex flex-wrap items-center gap-x-6 gap-y-2 p-4">
                  <div className="min-w-[10rem]">
                    <p className="font-semibold">{o.name}</p>
                    <div className="mt-1 flex flex-wrap gap-1.5">
                      <Badge variant={o.is_active ? 'default' : 'secondary'}>{o.is_active ? 'On' : 'Off'}</Badge>
                      <Badge variant="outline">{o.type === 'free_shipping' ? 'Free delivery' : o.type === 'order_bump' ? 'Checkout add-on' : o.type === 'buy_x_get_y' ? 'Buy X get Y' : o.type === 'bundle' ? 'Bundle' : 'Cart discount'}</Badge>
                    </div>
                  </div>
                  <div className="min-w-[12rem] flex-1 text-sm">
                    <p className="font-medium">{describeOffer(o, productName)}</p>
                    <p className="text-muted-foreground">
                      {o.ends_at ? `Until ${new Date(o.ends_at).toLocaleString('en-GB', { dateStyle: 'medium', timeStyle: 'short' })}` : 'No end date'}
                      {o.stack_coupon ? ' · works with coupons' : ' · not together with a coupon'}
                    </p>
                  </div>
                  <div className="text-sm">
                    <p><span className="font-semibold">{o.uses}</span> orders (30 days)</p>
                    <p className="text-muted-foreground">Discount given {taka(o.discount_given)} · average order {taka(o.aov)}{data?.baseline_aov ? ` (others ${taka(data.baseline_aov)})` : ''}</p>
                  </div>
                  <div className="ml-auto flex items-center gap-2">
                    <Switch aria-label={`${o.name} on`} checked={o.is_active} onCheckedChange={() => toggle(o)} disabled={save.isPending} />
                    <Button variant="outline" size="sm" onClick={() => setForm(fromOffer(o))} aria-label={`Edit ${o.name}`}><Pencil className="mr-1 h-4 w-4" />Edit</Button>
                  </div>
                </CardContent>
              </Card>
            ))}
          </div>
        )}
        <p className="text-xs text-muted-foreground">Offers are switched off, not deleted, so past orders keep their history. Orders you create or confirm by hand do not get offers.</p>
      </div>

      <Dialog open={!!form} onOpenChange={(o) => !o && setForm(null)}>
        <DialogContent className="max-h-[calc(100dvh-24px)] overflow-y-auto sm:max-w-lg">
          <DialogHeader><DialogTitle>{form?.id ? 'Edit offer' : 'New offer'}</DialogTitle></DialogHeader>
          {form && (
            <div className="space-y-3">
              <div className="grid grid-cols-2 gap-3">
                <div className="col-span-2 space-y-1.5"><Label htmlFor="of-name">Name (customers see it in the order summary)</Label>
                  <Input id="of-name" value={form.name} maxLength={120} placeholder="Big cart discount" onChange={(e) => setForm({ ...form, name: e.target.value })} /></div>
                <div className="space-y-1.5"><Label>Type</Label>
                  <Select value={form.type} disabled={!!form.id} onValueChange={(v) => setForm({ ...form, type: v as Form['type'] })}>
                    <SelectTrigger aria-label="Offer type"><SelectValue /></SelectTrigger>
                    <SelectContent><SelectItem value="cart_discount">Cart discount</SelectItem><SelectItem value="free_shipping">Free delivery</SelectItem><SelectItem value="order_bump">Checkout add-on</SelectItem><SelectItem value="buy_x_get_y">Buy X get Y (BOGO)</SelectItem><SelectItem value="bundle">Bundle price</SelectItem></SelectContent>
                  </Select></div>
                <div className="space-y-1.5"><Label htmlFor="of-prio">Priority</Label>
                  <Input id="of-prio" type="number" value={form.priority} onChange={(e) => setForm({ ...form, priority: e.target.value })} /></div>
              </div>

              {form.type === 'buy_x_get_y' ? (
                <div className="space-y-3">
                  <div className="grid grid-cols-[1fr_5rem] items-end gap-2">
                    <div className="space-y-1.5"><Label>Customer buys</Label>{productSelect(form.buy_product_id, (v) => setForm({ ...form, buy_product_id: v }), 'Buy product')}</div>
                    <div className="space-y-1.5"><Label htmlFor="of-bq">Qty</Label><Input id="of-bq" type="number" min={1} max={20} value={form.buy_qty} onChange={(e) => setForm({ ...form, buy_qty: e.target.value })} /></div>
                  </div>
                  <div className="grid grid-cols-[1fr_5rem] items-end gap-2">
                    <div className="space-y-1.5"><Label>and gets</Label>{productSelect(form.get_product_id, (v) => setForm({ ...form, get_product_id: v }), 'Get product')}</div>
                    <div className="space-y-1.5"><Label htmlFor="of-gq">Qty</Label><Input id="of-gq" type="number" min={1} max={20} value={form.get_qty} onChange={(e) => setForm({ ...form, get_qty: e.target.value })} /></div>
                  </div>
                  <div className="max-w-[12rem] space-y-1.5"><Label htmlFor="of-pct">Discount on the "get" items %</Label><Input id="of-pct" type="number" min={1} max={100} value={form.percent} onChange={(e) => setForm({ ...form, percent: e.target.value })} /></div>
                  <p className="text-xs text-muted-foreground">100% = free. With the same product in both places, "buy 2 get 1" gives one free for every 3 in the cart (the cheapest). Customers add the items themselves; the discount appears in the order summary. Only the better of this and a cart-step discount applies.</p>
                </div>
              ) : form.type === 'bundle' ? (
                <div className="space-y-3">
                  <Label>Products in the bundle (2 to 5 items in total)</Label>
                  {form.bundle.map((r, i) => (
                    <div key={i} className="grid grid-cols-[1fr_5rem_auto] items-end gap-2">
                      <div>{productSelect(r.product_id, (v) => setForm({ ...form, bundle: form.bundle.map((x, j) => (j === i ? { ...x, product_id: v } : x)) }), `Bundle product ${i + 1}`)}</div>
                      <Input aria-label={`Bundle quantity ${i + 1}`} type="number" min={1} max={20} value={r.qty} onChange={(e) => setForm({ ...form, bundle: form.bundle.map((x, j) => (j === i ? { ...x, qty: e.target.value } : x)) })} />
                      <Button type="button" variant="ghost" size="icon" aria-label={`Remove bundle line ${i + 1}`} disabled={form.bundle.length < 2} onClick={() => setForm({ ...form, bundle: form.bundle.filter((_, j) => j !== i) })}><Trash2 className="h-4 w-4" /></Button>
                    </div>
                  ))}
                  <Button type="button" variant="outline" size="sm" disabled={form.bundle.length >= 5} onClick={() => setForm({ ...form, bundle: [...form.bundle, { product_id: '', qty: '1' }] })}><Plus className="mr-1 h-4 w-4" />Add product</Button>
                  <div className="max-w-[12rem] space-y-1.5"><Label htmlFor="of-bundle-price">Bundle price ৳</Label><Input id="of-bundle-price" type="number" min={1} value={form.price} onChange={(e) => setForm({ ...form, price: e.target.value })} /></div>
                  <p className="text-xs text-muted-foreground">When the cart holds all these products in these quantities, the difference to their normal price is taken off. Two bundles in the cart count twice.</p>
                </div>
              ) : form.type === 'order_bump' ? (
                <div className="space-y-3">
                  <div className="space-y-1.5"><Label>Add-on product</Label>
                    <Select value={form.product_id} onValueChange={(v) => setForm({ ...form, product_id: v })}>
                      <SelectTrigger aria-label="Add-on product"><SelectValue placeholder="Choose a product" /></SelectTrigger>
                      <SelectContent>{products.map((p) => <SelectItem key={p.id} value={p.id}>{p.name_en} (৳{Math.round(p.price)})</SelectItem>)}</SelectContent>
                    </Select>
                    <p className="text-xs text-muted-foreground">Use a product without size or colour choices. Customers see a tick box at checkout; the product is added only when they tick it, and it is taken from stock like a normal item.</p></div>
                  <div className="grid grid-cols-2 gap-3">
                    <div className="space-y-1.5"><Label htmlFor="of-bprice">Special price ৳</Label><Input id="of-bprice" type="number" min={1} value={form.price} onChange={(e) => setForm({ ...form, price: e.target.value })} /></div>
                    <div className="space-y-1.5"><Label htmlFor="of-bmin">Only when the cart is ৳ (optional)</Label><Input id="of-bmin" type="number" min={0} value={form.min} onChange={(e) => setForm({ ...form, min: e.target.value })} /></div>
                  </div>
                  <div className="space-y-1.5"><Label htmlFor="of-bhead">Text next to the tick box (optional)</Label>
                    <Input id="of-bhead" maxLength={90} value={form.headline} placeholder="৳99-এ এটাও যোগ করুন" onChange={(e) => setForm({ ...form, headline: e.target.value })} /></div>
                </div>
              ) : form.type === 'cart_discount' ? (
                <div className="space-y-2">
                  <Label>Steps (the best step the cart reaches applies)</Label>
                  {form.tiers.map((t, i) => (
                    <div key={i} className="grid grid-cols-[1fr_7rem_1fr_auto] items-end gap-2">
                      <div className="space-y-1"><span className="text-xs text-muted-foreground">Cart from ৳</span><Input aria-label={`Step ${i + 1} cart from`} type="number" min={1} value={t.min} onChange={(e) => setTier(i, { min: e.target.value })} /></div>
                      <Select value={t.kind} onValueChange={(v) => setTier(i, { kind: v as TierForm['kind'] })}>
                        <SelectTrigger aria-label={`Step ${i + 1} type`}><SelectValue /></SelectTrigger>
                        <SelectContent><SelectItem value="percent">% off</SelectItem><SelectItem value="amount">৳ off</SelectItem></SelectContent>
                      </Select>
                      <div className="space-y-1"><span className="text-xs text-muted-foreground">{t.kind === 'percent' ? 'Percent' : 'Taka'}</span><Input aria-label={`Step ${i + 1} value`} type="number" min={1} value={t.value} onChange={(e) => setTier(i, { value: e.target.value })} /></div>
                      <Button type="button" variant="ghost" size="icon" aria-label={`Remove step ${i + 1}`} disabled={form.tiers.length < 2} onClick={() => setForm({ ...form, tiers: form.tiers.filter((_, j) => j !== i) })}><Trash2 className="h-4 w-4" /></Button>
                    </div>
                  ))}
                  <Button type="button" variant="outline" size="sm" disabled={form.tiers.length >= 6} onClick={() => setForm({ ...form, tiers: [...form.tiers, { ...emptyTier }] })}><Plus className="mr-1 h-4 w-4" />Add step</Button>
                  <div className="max-w-[12rem] space-y-1.5"><Label htmlFor="of-max">Max discount ৳ (optional)</Label>
                    <Input id="of-max" type="number" min={1} value={form.max_discount} onChange={(e) => setForm({ ...form, max_discount: e.target.value })} /></div>
                </div>
              ) : (
                <div className="grid grid-cols-2 gap-3">
                  <div className="space-y-1.5"><Label htmlFor="of-min">Delivery is free from ৳</Label><Input id="of-min" type="number" min={1} value={form.min} onChange={(e) => setForm({ ...form, min: e.target.value })} /></div>
                  <div className="space-y-1.5"><Label>Delivery area</Label>
                    <Select value={form.zone} onValueChange={(v) => setForm({ ...form, zone: v as Form['zone'] })}>
                      <SelectTrigger aria-label="Delivery area"><SelectValue /></SelectTrigger>
                      <SelectContent><SelectItem value="all">Everywhere</SelectItem><SelectItem value="inside_dhaka">Inside Dhaka</SelectItem><SelectItem value="outside_dhaka">Outside Dhaka</SelectItem></SelectContent>
                    </Select></div>
                </div>
              )}

              <div className="grid grid-cols-2 gap-3">
                <div className="space-y-1.5"><Label htmlFor="of-start">Starts (optional)</Label><Input id="of-start" type="datetime-local" value={form.starts_at} onChange={(e) => setForm({ ...form, starts_at: e.target.value })} /></div>
                <div className="space-y-1.5"><Label htmlFor="of-end">Ends (optional)</Label><Input id="of-end" type="datetime-local" value={form.ends_at} onChange={(e) => setForm({ ...form, ends_at: e.target.value })} /></div>
              </div>
              {form.type === 'cart_discount' && (
                <div className="flex items-start gap-2"><Switch id="of-stack" checked={form.stack_coupon} onCheckedChange={(v) => setForm({ ...form, stack_coupon: v })} />
                  <Label htmlFor="of-stack" className="leading-snug">Also give this discount when the customer comes with an ad-link coupon (otherwise the coupon wins)</Label></div>
              )}
              <div className="flex items-center gap-2"><Switch id="of-active" checked={form.is_active} onCheckedChange={(v) => setForm({ ...form, is_active: v })} /><Label htmlFor="of-active">On</Label></div>
            </div>
          )}
          <DialogFooter>
            <Button variant="outline" onClick={() => setForm(null)}>Cancel</Button>
            <Button disabled={save.isPending || !valid} onClick={() => form && save.mutate(form)}>
              {save.isPending && <Loader2 className="mr-2 h-4 w-4 animate-spin" />}Save offer
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </AdminLayout>
  );
}
