import { useEffect, useState } from 'react';
import { phoneToSave, toServerPhone } from '@/lib/adminPhone';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { AlertTriangle, ExternalLink, Loader2, Minus, Package, Pencil, Plus, Tag, Trash2 } from 'lucide-react';
import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle } from '@/components/ui/dialog';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { Textarea } from '@/components/ui/textarea';
import { RadioGroup, RadioGroupItem } from '@/components/ui/radio-group';
import { supabase } from '@/integrations/supabase/client';
import { customerNote, isRecoveryMetadata } from '@/lib/orderNotes';
import { useToast } from '@/hooks/use-toast';
import { useShippingRates } from '@/hooks/useSettings';
import AddOrderItemModal from '@/components/admin/AddOrderItemModal';
import EditDiscountModal from '@/components/admin/EditDiscountModal';
import type { Order, ShippingZone } from '@/types/database';

interface QuickItem {
  id: string; product_id: string; product_name: string; product_price: number; quantity: number; total: number;
  size: string | null; color: string | null; image?: string | null;
}

const rpc = supabase.rpc.bind(supabase) as unknown as (fn: string, args: Record<string, unknown>) => Promise<{ error: { message: string } | null }>;
const taka = (n: unknown) => `৳${Math.round(Number(n || 0)).toLocaleString('en-US')}`;

/**
 * Order list shortcut (click the customer): name, phone, address, zone, delivery charge, items (quantity,
 * price, add, remove) and discount — without opening the full order page. Items change only before the
 * courier is booked; the server checks this again.
 */
export default function OrderQuickEdit({ order, open, onOpenChange, onOpenDetails }: {
  order: Order | null; open: boolean; onOpenChange: (v: boolean) => void; onOpenDetails: (o: Order) => void;
}) {
  const { toast } = useToast();
  const client = useQueryClient();
  const { data: rates } = useShippingRates();
  const [name, setName] = useState('');
  const [phone, setPhone] = useState('');
  const [address, setAddress] = useState('');
  const [zone, setZone] = useState<string>('');
  const [ship, setShip] = useState('');
  const [note, setNote] = useState('');
  const [saving, setSaving] = useState(false);
  const [busyItem, setBusyItem] = useState<string | null>(null);
  const [priceEdit, setPriceEdit] = useState<{ id: string; value: string } | null>(null);
  const [addOpen, setAddOpen] = useState(false);
  const [discountOpen, setDiscountOpen] = useState(false);

  // The list row can be older than the database after an edit; read the order fresh.
  const { data: fresh, refetch: refetchOrder } = useQuery({
    queryKey: ['quick-edit-order', order?.id],
    enabled: open && !!order,
    queryFn: async () => {
      const { data, error } = await supabase.from('orders').select('*').eq('id', order!.id).single();
      if (error) throw error;
      return data as unknown as Order;
    },
  });
  const o = fresh ?? order;

  const { data: items, isLoading: itemsLoading, refetch: refetchItems } = useQuery({
    queryKey: ['quick-edit-items', order?.id],
    enabled: open && !!order,
    queryFn: async () => {
      const { data, error } = await supabase.from('order_items').select('*,products:product_id(product_images(image_url,sort_order))').eq('order_id', order!.id).order('created_at');
      if (error) throw error;
      return ((data ?? []) as Record<string, unknown>[]).map((i) => {
        const imgs = ((i.products as { product_images?: { image_url: string; sort_order: number | null }[] } | null)?.product_images ?? [])
          .slice().sort((a, b) => (a.sort_order ?? 0) - (b.sort_order ?? 0));
        return { ...i, image: imgs[0]?.image_url ?? null } as unknown as QuickItem;
      });
    },
  });

  useEffect(() => {
    if (open && order) {
      setName(order.customer_name || '');
      setPhone(order.customer_phone || '');
      setAddress(order.customer_address || '');
      setZone(order.shipping_zone || '');
      setShip(String(Number(order.shipping_cost) || 0));
      setNote(customerNote(order.notes) || '');
      setPriceEdit(null);
    }
  }, [open, order]);

  if (!order || !o) return null;
  const itemsLocked = !['pending', 'confirmed'].includes(o.status) || !!o.consignment_id || o.is_deleted;
  const refreshAll = async () => {
    await Promise.all([refetchItems(), refetchOrder()]);
    for (const key of ['admin-orders', 'order-items', 'order-finance', 'order-products', 'admin-order-products']) client.invalidateQueries({ queryKey: [key] });
  };

  const onZone = (z: string) => {
    setZone(z);
    if (Number(ship) > 0 && rates) setShip(String(z === 'outside_dhaka' ? rates.outside_dhaka : rates.inside_dhaka));
  };

  const saveCustomer = async () => {
    if (!name.trim() || !phone.trim() || !address.trim()) { toast({ title: 'সব ফিল্ড পূরণ করুন', variant: 'destructive' }); return; }
    const phoneToStore = phoneToSave(phone, o.customer_phone);
    if (!phoneToStore) { toast({ title: 'সঠিক ফোন নম্বর দিন (01XXXXXXXXX বা 8801XXXXXXXXX)', variant: 'destructive' }); return; }
    if (!zone) { toast({ title: 'Select a shipping zone', variant: 'destructive' }); return; }
    const shipping = Math.max(0, Number(ship) || 0);
    setSaving(true);
    try {
      const total = Math.max(0, Number(o.subtotal) + shipping - Number(o.discount_amount || 0));
      // Recovery metadata (abandoned checkout JSON) keeps its other keys; only the customer's note changes.
      let notesValue: string | null = note.trim() || null;
      if (isRecoveryMetadata(o.notes)) {
        try { notesValue = JSON.stringify({ ...JSON.parse(o.notes as string), customer_note: note.trim() }); } catch { /* keep plain note */ }
      }
      const { error } = await supabase.from('orders').update({
        notes: notesValue,
        customer_name: name.trim(), customer_phone: phoneToStore, customer_address: address.trim(),
        shipping_zone: zone as ShippingZone, shipping_cost: shipping, total,
        // A new address: the place read from the old one no longer applies (Purchase reads the new address).
        ...(address.trim() !== (o.customer_address || '') && (o as unknown as { geo_source?: string }).geo_source !== 'admin'
          ? { geo_division: null, geo_district: null, geo_upazila: null, geo_postcode: null, geo_confidence: null, geo_source: null } : {}),
      } as never).eq('id', o.id);
      if (error) throw error;
      if (o.customer_id) {
        await supabase.from('customers').update({ name: name.trim(), ...(toServerPhone(phoneToStore) !== toServerPhone(o.customer_phone) ? { phone: toServerPhone(phoneToStore) as string } : {}), address: address.trim() }).eq('id', o.customer_id);
      }
      toast({ title: 'কাস্টমার তথ্য আপডেট হয়েছে' });
      await refreshAll();
    } catch (e) {
      toast({ title: 'আপডেট ব্যর্থ', description: (e as Error).message, variant: 'destructive' });
    } finally {
      setSaving(false);
    }
  };

  const runItem = async (id: string, fn: string, args: Record<string, unknown>, done: string) => {
    setBusyItem(id);
    try {
      const { error } = await rpc(fn, { _order_id: o.id, ...args });
      if (error) throw new Error(error.message);
      toast({ title: done });
      await refreshAll();
    } catch (e) {
      toast({ title: 'Could not update', description: (e as Error).message, variant: 'destructive' });
    } finally {
      setBusyItem(null);
    }
  };

  const savePrice = (item: QuickItem) => {
    if (!priceEdit) return;
    const p = Number(priceEdit.value);
    if (!Number.isFinite(p) || p < 0) { toast({ title: 'Enter a valid price', variant: 'destructive' }); return; }
    setPriceEdit(null);
    if (p !== Number(item.product_price)) runItem(item.id, 'admin_update_order_item_price', { _item_id: item.id, _price: p }, 'Price updated');
  };

  const shipping = Math.max(0, Number(ship) || 0);
  const customerChanged = name !== (o.customer_name || '') || phone !== (o.customer_phone || '') || address !== (o.customer_address || '')
    || note.trim() !== (customerNote(o.notes) || '') || zone !== (o.shipping_zone || '') || shipping !== Number(o.shipping_cost || 0);

  return (
    <>
      <Dialog open={open} onOpenChange={onOpenChange}>
        <DialogContent className="max-h-[92vh] max-w-2xl overflow-y-auto">
          <DialogHeader>
            <DialogTitle className="flex items-center gap-2"><Pencil className="h-4 w-4" />Quick edit · #{o.order_number}</DialogTitle>
            <DialogDescription>Customer, items and price. Courier history and everything else is in the full details.</DialogDescription>
          </DialogHeader>

          <section className="space-y-3">
            <h3 className="text-sm font-semibold">Customer</h3>
            {o.consignment_id && (
              <p className="flex gap-1.5 rounded-md border border-amber-300 bg-amber-50 p-2 text-xs text-amber-900 dark:border-amber-800 dark:bg-amber-950 dark:text-amber-200">
                <AlertTriangle className="mt-0.5 h-3.5 w-3.5 shrink-0" />Already booked with the courier ({o.consignment_id}). Changes here do not reach the courier — update it in the courier panel too.
              </p>
            )}
            <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
              <div className="space-y-1"><Label htmlFor="qe-name">Name</Label><Input id="qe-name" value={name} onChange={(e) => setName(e.target.value)} /></div>
              <div className="space-y-1"><Label htmlFor="qe-phone">Phone</Label><Input id="qe-phone" inputMode="tel" value={phone} onChange={(e) => setPhone(e.target.value)} /></div>
            </div>
            <div className="space-y-1"><Label htmlFor="qe-address">Address</Label><Textarea id="qe-address" rows={2} value={address} onChange={(e) => setAddress(e.target.value)} /></div>
            <div className="space-y-1">
              <Label htmlFor="qe-note">Note (goes to the courier)</Label>
              <Textarea id="qe-note" rows={2} maxLength={500} value={note} onChange={(e) => setNote(e.target.value)} placeholder="e.g. Deliver on 25 Dec, call before coming" />
            </div>
            <div className="flex flex-wrap items-end gap-4">
              <RadioGroup value={zone} onValueChange={onZone} className="flex gap-4">
                <div className="flex items-center gap-1.5"><RadioGroupItem value="inside_dhaka" id="qe-in" /><Label htmlFor="qe-in">Inside Dhaka</Label></div>
                <div className="flex items-center gap-1.5"><RadioGroupItem value="outside_dhaka" id="qe-out" /><Label htmlFor="qe-out">Outside Dhaka</Label></div>
              </RadioGroup>
              <div className="space-y-1"><Label htmlFor="qe-ship">Delivery charge ৳</Label><Input id="qe-ship" className="h-9 w-28" type="number" min={0} value={ship} onChange={(e) => setShip(e.target.value)} /></div>
              <Button size="sm" onClick={saveCustomer} disabled={saving || !customerChanged} className="ml-auto">
                {saving && <Loader2 className="mr-1 h-3.5 w-3.5 animate-spin" />}Save customer
              </Button>
            </div>
          </section>

          <section className="space-y-2 border-t pt-4">
            <div className="flex items-center justify-between gap-2">
              <h3 className="flex items-center gap-1.5 text-sm font-semibold"><Package className="h-4 w-4" />Items</h3>
              <Button size="sm" variant="outline" className="gap-1" onClick={() => setAddOpen(true)} disabled={itemsLocked}><Plus className="h-3.5 w-3.5" />Add item</Button>
            </div>
            {itemsLocked && <p className="text-xs text-muted-foreground">Items can only be changed before the order is booked with the courier.</p>}
            {itemsLoading ? <Loader2 className="h-4 w-4 animate-spin" /> : (items ?? []).map((item) => (
              <div key={item.id} className="flex flex-wrap items-center gap-2 rounded-md border p-2">
                {item.image ? <img src={item.image} alt="" className="h-10 w-10 rounded object-cover" /> : <div className="h-10 w-10 rounded bg-muted" />}
                <div className="min-w-0 flex-1">
                  <p className="truncate text-sm font-medium" title={item.product_name}>{item.product_name}</p>
                  {(item.size || item.color) && <p className="text-xs text-muted-foreground">{[item.size, item.color].filter(Boolean).join(' · ')}</p>}
                </div>
                <div className="flex items-center gap-1">
                  <Button size="icon" variant="outline" className="h-7 w-7" aria-label="Less" disabled={itemsLocked || busyItem === item.id || item.quantity <= 1}
                    onClick={() => runItem(item.id, 'admin_update_order_item_quantity', { _item_key: item.id, _quantity: item.quantity - 1 }, 'Quantity updated')}><Minus className="h-3 w-3" /></Button>
                  <span className="w-6 text-center text-sm tabular-nums">{busyItem === item.id ? <Loader2 className="mx-auto h-3.5 w-3.5 animate-spin" /> : item.quantity}</span>
                  <Button size="icon" variant="outline" className="h-7 w-7" aria-label="More" disabled={itemsLocked || busyItem === item.id}
                    onClick={() => runItem(item.id, 'admin_update_order_item_quantity', { _item_key: item.id, _quantity: item.quantity + 1 }, 'Quantity updated')}><Plus className="h-3 w-3" /></Button>
                </div>
                <div className="w-28 text-right text-sm">
                  {priceEdit?.id === item.id ? (
                    <Input autoFocus className="h-7 text-right" type="number" min={0} value={priceEdit.value} aria-label="Unit price"
                      onChange={(e) => setPriceEdit({ id: item.id, value: e.target.value })} onBlur={() => savePrice(item)}
                      onKeyDown={(e) => { if (e.key === 'Enter') savePrice(item); if (e.key === 'Escape') setPriceEdit(null); }} />
                  ) : (
                    <button type="button" className="tabular-nums hover:underline disabled:no-underline" disabled={itemsLocked} title={itemsLocked ? undefined : 'Change price'}
                      onClick={() => setPriceEdit({ id: item.id, value: String(Number(item.product_price)) })}>
                      {taka(item.product_price)} <span className="text-xs text-muted-foreground">each</span>
                    </button>
                  )}
                  <div className="font-semibold tabular-nums">{taka(item.total)}</div>
                </div>
                <Button size="icon" variant="ghost" className="h-7 w-7 text-red-600" aria-label="Remove item" disabled={itemsLocked || busyItem === item.id || (items?.length ?? 0) <= 1}
                  onClick={() => runItem(item.id, 'admin_remove_order_item', { _item_id: item.id }, 'Item removed, stock restored')}><Trash2 className="h-3.5 w-3.5" /></Button>
              </div>
            ))}
          </section>

          <section className="space-y-1 border-t pt-4 text-sm">
            <div className="flex justify-between"><span className="text-muted-foreground">Subtotal</span><span className="tabular-nums">{taka(o.subtotal)}</span></div>
            <div className="flex justify-between"><span className="text-muted-foreground">Delivery</span><span className="tabular-nums">{Number(o.shipping_cost) ? taka(o.shipping_cost) : 'Free'}</span></div>
            <div className="flex items-center justify-between">
              <span className="text-muted-foreground">Discount</span>
              <span className="flex items-center gap-1 tabular-nums">−{taka(o.discount_amount)}
                <Button size="icon" variant="ghost" className="h-6 w-6" aria-label="Edit discount" onClick={() => setDiscountOpen(true)} disabled={!!o.is_deleted}><Tag className="h-3.5 w-3.5" /></Button>
              </span>
            </div>
            <div className="flex justify-between border-t pt-1 text-base font-semibold"><span>Total</span><span className="tabular-nums">{taka(o.total)}</span></div>
          </section>

          <div className="flex justify-end border-t pt-3">
            <Button variant="outline" className="gap-1.5" onClick={() => { onOpenChange(false); onOpenDetails(o); }}><ExternalLink className="h-4 w-4" />Full details</Button>
          </div>
        </DialogContent>
      </Dialog>
      <AddOrderItemModal open={addOpen} onOpenChange={setAddOpen} orderId={o.id} onItemAdded={refreshAll} />
      <EditDiscountModal open={discountOpen} onOpenChange={setDiscountOpen} orderId={o.id} currentDiscount={Number(o.discount_amount || 0)}
        currentNote={o.discount_note ?? null} subtotal={Number(o.subtotal)} shippingCost={Number(o.shipping_cost)} onDiscountUpdated={refreshAll} />
    </>
  );
}
