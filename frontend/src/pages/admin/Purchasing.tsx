import { useMemo, useState } from 'react';
import { Loader2, Pencil, Plus, Trash2 } from 'lucide-react';
import { toast } from 'sonner';
import AdminLayout from '@/components/admin/AdminLayout';
import AdminPageHeader from '@/components/admin/AdminPageHeader';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { Card, CardContent } from '@/components/ui/card';
import { Dialog, DialogContent, DialogFooter, DialogHeader, DialogTitle } from '@/components/ui/dialog';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@/components/ui/select';
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from '@/components/ui/table';
import { Tabs, TabsContent, TabsList, TabsTrigger } from '@/components/ui/tabs';
import { Textarea } from '@/components/ui/textarea';
import {
  STATUS_LABEL, averagePreview, draftTotal, landedPreview, money, taka, usePurchase, usePurchasing, usePurchasingActions, useVariantOptions,
  type DraftItem, type PurchaseRow, type Supplier, type VariantOption,
} from '@/lib/purchasing';

const today = () => new Date().toLocaleDateString('en-CA', { timeZone: 'Asia/Dhaka' });
const errText = (e: unknown) => (e instanceof Error ? e.message : 'Something went wrong');
const statusClass: Record<PurchaseRow['status'], string> = {
  ordered: 'bg-amber-100 text-amber-800 hover:bg-amber-100', received: 'bg-green-100 text-green-800 hover:bg-green-100', cancelled: 'bg-muted text-muted-foreground hover:bg-muted',
};

// ---- order form ---------------------------------------------------------------------------------------------------

type Line = { key: string; variant_id: string; qty: string; unit_cost: string };
let lineKey = 0;
const newLine = (): Line => ({ key: String(++lineKey), variant_id: '', qty: '1', unit_cost: '' });

function OrderDialog({ open, onClose, suppliers, editId }: { open: boolean; onClose: () => void; suppliers: Supplier[]; editId: string | null }) {
  const options = useVariantOptions();
  const existing = usePurchase(editId);
  const { savePurchase } = usePurchasingActions();
  const [supplier, setSupplier] = useState('');
  const [orderedAt, setOrderedAt] = useState(today());
  const [expectedAt, setExpectedAt] = useState('');
  const [extra, setExtra] = useState('0');
  const [note, setNote] = useState('');
  const [lines, setLines] = useState<Line[]>([newLine()]);
  const [loadedFor, setLoadedFor] = useState<string | null>(null);

  const byVariant = useMemo(() => new Map((options.data ?? []).map((o) => [o.variant_id, o])), [options.data]);
  // Editing: fill the form once the order and the product list are both here.
  if (editId && existing.data && options.data && loadedFor !== editId) {
    const po = existing.data;
    setLoadedFor(editId); setSupplier(po.supplier_id); setOrderedAt(po.ordered_at); setExpectedAt(po.expected_at ?? ''); setExtra(String(po.extra_cost)); setNote(po.note ?? '');
    setLines(po.items.map((i) => ({
      key: String(++lineKey), qty: String(i.qty), unit_cost: String(Number(i.unit_cost)),
      variant_id: i.variant_id ?? options.data.find((o) => o.product_id === i.product_id)?.variant_id ?? '',
    })));
  }

  const parsed = lines.map((l) => ({ l, o: byVariant.get(l.variant_id), qty: Math.trunc(Number(l.qty)), cost: Number(l.unit_cost) }));
  const valid = parsed.filter((p) => p.o && p.qty >= 1 && Number.isFinite(p.cost) && p.cost >= 0 && l_ok(p.l));
  const extraN = Number(extra) >= 0 && Number.isFinite(Number(extra)) ? Number(extra) : 0;
  const landed = landedPreview(valid.map((p) => ({ qty: p.qty, unit_cost: p.cost })), extraN);
  const canSave = !!supplier && valid.length === lines.length && lines.length > 0 && new Set(valid.map((p) => p.o!.product_id)).size === valid.length;

  const submit = () => {
    const items: DraftItem[] = valid.map((p) => ({ product_id: p.o!.product_id, variant_id: p.o!.variant_id, qty: p.qty, unit_cost: p.cost }));
    savePurchase.mutate(
      { id: editId ?? undefined, supplier_id: supplier, ordered_at: orderedAt, expected_at: expectedAt || null, extra_cost: extraN, note: note.trim() || null, items },
      { onSuccess: (r) => { toast.success(`Purchase order #${(r as { po_number: number }).po_number} saved`); onClose(); }, onError: (e) => toast.error(errText(e)) },
    );
  };
  const setLine = (key: string, patch: Partial<Line>) => setLines((ls) => ls.map((l) => (l.key === key ? { ...l, ...patch } : l)));
  const pick = (key: string, id: string) => {
    const o = byVariant.get(id);
    setLine(key, { variant_id: id, ...(o?.cost != null ? { unit_cost: String(o.cost) } : {}) });
  };

  return (
    <Dialog open={open} onOpenChange={(v) => !v && onClose()}>
      <DialogContent className="max-w-3xl max-h-[90vh] overflow-y-auto">
        <DialogHeader><DialogTitle>{editId ? 'Edit purchase order' : 'New purchase order'}</DialogTitle></DialogHeader>
        {editId && !existing.data ? <Loader2 className="mx-auto h-5 w-5 animate-spin" /> : (
          <div className="space-y-4">
            <div className="grid gap-3 sm:grid-cols-3">
              <div className="space-y-1.5">
                <Label>Supplier</Label>
                <Select value={supplier} onValueChange={setSupplier}>
                  <SelectTrigger><SelectValue placeholder="Choose supplier" /></SelectTrigger>
                  <SelectContent>{suppliers.filter((s) => s.is_active || s.id === supplier).map((s) => <SelectItem key={s.id} value={s.id}>{s.name}</SelectItem>)}</SelectContent>
                </Select>
              </div>
              <div className="space-y-1.5"><Label>Order date</Label><Input type="date" value={orderedAt} onChange={(e) => setOrderedAt(e.target.value)} /></div>
              <div className="space-y-1.5"><Label>Expected on (optional)</Label><Input type="date" value={expectedAt} onChange={(e) => setExpectedAt(e.target.value)} /></div>
            </div>

            <div className="space-y-2">
              <Label>Items</Label>
              {lines.map((l, idx) => {
                const p = parsed[idx];
                const li = valid.findIndex((v) => v.l.key === l.key);
                const o: VariantOption | undefined = p.o;
                return (
                  <div key={l.key} className="grid gap-2 rounded-md border p-2 sm:grid-cols-[1fr_90px_120px_auto] sm:items-start">
                    <div className="space-y-1">
                      <Select value={l.variant_id} onValueChange={(v) => pick(l.key, v)}>
                        <SelectTrigger><SelectValue placeholder="Choose product" /></SelectTrigger>
                        <SelectContent>{(options.data ?? []).map((v) => <SelectItem key={v.variant_id} value={v.variant_id}>{v.label}</SelectItem>)}</SelectContent>
                      </Select>
                      {o && li >= 0 && (
                        <p className="text-xs text-muted-foreground">
                          In stock {o.stock} · current cost {o.cost == null ? '—' : taka(o.cost)} · lands at {taka(landed[li])}
                          {' '}→ new average {taka(averagePreview(o.stock, o.cost, p.qty, landed[li]))}
                        </p>
                      )}
                    </div>
                    <Input type="number" min={1} step={1} inputMode="numeric" placeholder="Qty" value={l.qty} onChange={(e) => setLine(l.key, { qty: e.target.value })} />
                    <Input type="number" min={0} step="0.01" inputMode="decimal" placeholder="Unit cost" value={l.unit_cost} onChange={(e) => setLine(l.key, { unit_cost: e.target.value })} />
                    <Button type="button" variant="ghost" size="icon" disabled={lines.length === 1} onClick={() => setLines((ls) => ls.filter((x) => x.key !== l.key))} aria-label="Remove item"><Trash2 className="h-4 w-4" /></Button>
                  </div>
                );
              })}
              <Button type="button" variant="outline" size="sm" className="gap-1.5" onClick={() => setLines((ls) => [...ls, newLine()])}><Plus className="h-4 w-4" />Add item</Button>
            </div>

            <div className="grid gap-3 sm:grid-cols-2">
              <div className="space-y-1.5">
                <Label>Extra costs (freight, customs, etc.)</Label>
                <Input type="number" min={0} step="0.01" inputMode="decimal" value={extra} onChange={(e) => setExtra(e.target.value)} />
                <p className="text-xs text-muted-foreground">Shared across the items by value, so each unit's cost includes its part.</p>
              </div>
              <div className="space-y-1.5"><Label>Note</Label><Textarea rows={2} value={note} onChange={(e) => setNote(e.target.value)} maxLength={2000} /></div>
            </div>
            <p className="text-sm font-medium">Order total: {taka(draftTotal(valid.map((p) => ({ qty: p.qty, unit_cost: p.cost })), extraN))}</p>
          </div>
        )}
        <DialogFooter>
          <Button variant="outline" onClick={onClose}>Close</Button>
          <Button disabled={!canSave || savePurchase.isPending} onClick={submit}>{savePurchase.isPending && <Loader2 className="mr-2 h-4 w-4 animate-spin" />}Save order</Button>
        </DialogFooter>
        {!canSave && lines.some((l) => l.variant_id) && <p className="text-xs text-muted-foreground">Every line needs a product, a whole quantity and a cost; a product can appear once.</p>}
      </DialogContent>
    </Dialog>
  );
}
const l_ok = (l: Line) => l.variant_id !== '' && l.unit_cost.trim() !== '';

// ---- order detail -------------------------------------------------------------------------------------------------

function DetailDialog({ id, onClose, onEdit }: { id: string | null; onClose: () => void; onEdit: (id: string) => void }) {
  const { data: po } = usePurchase(id);
  const { receive, cancel, pay } = usePurchasingActions();
  const [amount, setAmount] = useState('');
  const [method, setMethod] = useState('');
  const run = (p: { mutate: (v: string, o: { onSuccess: () => void; onError: (e: unknown) => void }) => void }, msg: string) =>
    p.mutate(id!, { onSuccess: () => toast.success(msg), onError: (e) => toast.error(errText(e)) });
  const addPay = () => pay.mutate(
    { supplier_id: po!.supplier_id, purchase_id: po!.id, amount: Number(amount), paid_at: today(), method: method.trim() || null },
    { onSuccess: () => { toast.success('Payment recorded'); setAmount(''); setMethod(''); }, onError: (e) => toast.error(errText(e)) },
  );
  return (
    <Dialog open={!!id} onOpenChange={(v) => !v && onClose()}>
      <DialogContent className="max-w-3xl max-h-[90vh] overflow-y-auto">
        <DialogHeader><DialogTitle>{po ? `Purchase order #${po.po_number}` : 'Purchase order'}</DialogTitle></DialogHeader>
        {!po ? <Loader2 className="mx-auto h-5 w-5 animate-spin" /> : (
          <div className="space-y-4">
            <div className="flex flex-wrap items-center gap-2 text-sm">
              <Badge className={statusClass[po.status]}>{STATUS_LABEL[po.status]}</Badge>
              <span>Ordered {po.ordered_at}</span>
              {po.expected_at && po.status === 'ordered' && <span>· expected {po.expected_at}</span>}
              {po.received_at && <span>· received {po.received_at.slice(0, 10)}</span>}
            </div>
            <Table>
              <TableHeader><TableRow><TableHead>Product</TableHead><TableHead className="text-right">Qty</TableHead><TableHead className="text-right">Unit cost</TableHead><TableHead className="text-right">Landed</TableHead><TableHead className="text-right">Average before → after</TableHead></TableRow></TableHeader>
              <TableBody>
                {po.items.map((i) => (
                  <TableRow key={i.id}>
                    <TableCell>{i.product_name}</TableCell><TableCell className="text-right">{i.qty}</TableCell><TableCell className="text-right">{taka(i.unit_cost)}</TableCell>
                    <TableCell className="text-right">{i.landed_unit_cost == null ? '—' : taka(i.landed_unit_cost)}</TableCell>
                    <TableCell className="text-right">{i.new_avg_cost == null ? '—' : `${i.prev_avg_cost == null ? '—' : taka(i.prev_avg_cost)} → ${taka(i.new_avg_cost)}`}</TableCell>
                  </TableRow>
                ))}
              </TableBody>
            </Table>
            <div className="text-sm space-y-0.5 text-right">
              <p>Goods {taka(po.goods)} + extra {taka(po.extra_cost)}</p>
              <p className="font-semibold">Total {taka(po.total)}</p>
              <p className="text-muted-foreground">Paid on this order {taka(po.paid)}</p>
            </div>
            {po.note && <p className="text-sm text-muted-foreground">{po.note}</p>}

            {po.status === 'ordered' && (
              <div className="flex flex-wrap gap-2">
                <Button disabled={receive.isPending} onClick={() => run(receive, 'Received: stock and average cost updated')}>{receive.isPending && <Loader2 className="mr-2 h-4 w-4 animate-spin" />}Mark as received</Button>
                <Button variant="outline" className="gap-1.5" onClick={() => onEdit(po.id)}><Pencil className="h-4 w-4" />Edit</Button>
                <Button variant="outline" disabled={cancel.isPending} onClick={() => window.confirm('Cancel this purchase order? Nothing is added to stock.') && run(cancel, 'Order cancelled')}>Cancel order</Button>
              </div>
            )}

            {po.status !== 'cancelled' && (
              <div className="space-y-2 border-t pt-3">
                <Label>Payments</Label>
                {po.payments.map((p) => <p key={p.id} className="text-sm">{p.paid_at} · {taka(p.amount)}{p.method ? ` · ${p.method}` : ''}</p>)}
                {po.payments.length === 0 && <p className="text-sm text-muted-foreground">No payments yet.</p>}
                <div className="flex flex-wrap gap-2">
                  <Input className="w-32" type="number" min={0} step="0.01" inputMode="decimal" placeholder="Amount" value={amount} onChange={(e) => setAmount(e.target.value)} />
                  <Input className="w-40" placeholder="Method (bKash, cash…)" value={method} onChange={(e) => setMethod(e.target.value)} maxLength={32} />
                  <Button variant="outline" disabled={!(Number(amount) > 0) || pay.isPending} onClick={addPay}>Record payment</Button>
                </div>
              </div>
            )}
          </div>
        )}
      </DialogContent>
    </Dialog>
  );
}

// ---- suppliers ----------------------------------------------------------------------------------------------------

function SupplierDialog({ supplier, onClose }: { supplier: Partial<Supplier> | null; onClose: () => void }) {
  const { saveSupplier } = usePurchasingActions();
  const [f, setF] = useState<Partial<Supplier> | null>(null);
  const cur = f ?? supplier;
  if (supplier && f === null) setF(supplier);
  const set = (patch: Partial<Supplier>) => setF({ ...(cur ?? {}), ...patch });
  return (
    <Dialog open={!!supplier} onOpenChange={(v) => { if (!v) { setF(null); onClose(); } }}>
      <DialogContent>
        <DialogHeader><DialogTitle>{cur?.id ? 'Edit supplier' : 'New supplier'}</DialogTitle></DialogHeader>
        <div className="space-y-3">
          <div className="space-y-1.5"><Label>Name</Label><Input value={cur?.name ?? ''} onChange={(e) => set({ name: e.target.value })} maxLength={190} /></div>
          <div className="space-y-1.5"><Label>Phone</Label><Input value={cur?.phone ?? ''} onChange={(e) => set({ phone: e.target.value })} maxLength={50} /></div>
          <div className="space-y-1.5"><Label>Address</Label><Textarea rows={2} value={cur?.address ?? ''} onChange={(e) => set({ address: e.target.value })} /></div>
          <div className="space-y-1.5"><Label>Note</Label><Textarea rows={2} value={cur?.note ?? ''} onChange={(e) => set({ note: e.target.value })} /></div>
          {cur?.id && (
            <label className="flex items-center gap-2 text-sm"><input type="checkbox" checked={cur.is_active !== false} onChange={(e) => set({ is_active: e.target.checked })} />Active (shown when creating orders)</label>
          )}
        </div>
        <DialogFooter>
          <Button variant="outline" onClick={() => { setF(null); onClose(); }}>Close</Button>
          <Button disabled={!cur?.name?.trim() || saveSupplier.isPending} onClick={() => saveSupplier.mutate(cur!, { onSuccess: () => { toast.success('Supplier saved'); setF(null); onClose(); }, onError: (e) => toast.error(errText(e)) })}>Save</Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}

function PaySupplierDialog({ supplier, onClose }: { supplier: Supplier | null; onClose: () => void }) {
  const { pay } = usePurchasingActions();
  const [amount, setAmount] = useState('');
  const [method, setMethod] = useState('');
  return (
    <Dialog open={!!supplier} onOpenChange={(v) => !v && onClose()}>
      <DialogContent>
        <DialogHeader><DialogTitle>Pay {supplier?.name}</DialogTitle></DialogHeader>
        <p className="text-sm text-muted-foreground">Owed for received orders: {supplier ? taka(supplier.due) : ''}</p>
        <div className="grid gap-3 sm:grid-cols-2">
          <div className="space-y-1.5"><Label>Amount</Label><Input type="number" min={0} step="0.01" inputMode="decimal" value={amount} onChange={(e) => setAmount(e.target.value)} /></div>
          <div className="space-y-1.5"><Label>Method</Label><Input value={method} onChange={(e) => setMethod(e.target.value)} maxLength={32} placeholder="bKash, cash, bank" /></div>
        </div>
        <DialogFooter>
          <Button variant="outline" onClick={onClose}>Close</Button>
          <Button disabled={!(Number(amount) > 0) || pay.isPending} onClick={() => pay.mutate({ supplier_id: supplier!.id, amount: money(amount), paid_at: today(), method: method.trim() || null },
            { onSuccess: () => { toast.success('Payment recorded'); setAmount(''); setMethod(''); onClose(); }, onError: (e) => toast.error(errText(e)) })}>Record payment</Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}

// ---- page ---------------------------------------------------------------------------------------------------------

export default function Purchasing() {
  const { data, isLoading, error } = usePurchasing();
  const [orderDialog, setOrderDialog] = useState<{ edit: string | null } | null>(null);
  const [detail, setDetail] = useState<string | null>(null);
  const [supplier, setSupplier] = useState<Partial<Supplier> | null>(null);
  const [paying, setPaying] = useState<Supplier | null>(null);
  const suppliers = data?.suppliers ?? [];

  return (
    <AdminLayout>
      <AdminPageHeader title="Purchasing" description="Suppliers, purchase orders and what you owe. Receiving an order adds stock and updates the average buying price.">
        <Button className="gap-1.5" disabled={suppliers.length === 0} onClick={() => setOrderDialog({ edit: null })}><Plus className="h-4 w-4" />New order</Button>
      </AdminPageHeader>

      {error ? <p className="text-sm text-destructive">{errText(error)}</p> : isLoading || !data ? <Loader2 className="h-5 w-5 animate-spin" /> : (
        <Tabs defaultValue="orders">
          <TabsList><TabsTrigger value="orders">Purchase orders</TabsTrigger><TabsTrigger value="suppliers">Suppliers{data.due_total > 0 ? ` · owed ${taka(data.due_total)}` : ''}</TabsTrigger></TabsList>
          <TabsContent value="orders">
            <Card><CardContent className="p-0 overflow-x-auto">
              <Table>
                <TableHeader><TableRow><TableHead>#</TableHead><TableHead>Supplier</TableHead><TableHead>Status</TableHead><TableHead>Ordered</TableHead><TableHead>Expected</TableHead><TableHead className="text-right">Units</TableHead><TableHead className="text-right">Total</TableHead><TableHead className="text-right">Paid</TableHead></TableRow></TableHeader>
                <TableBody>
                  {data.orders.map((o) => (
                    <TableRow key={o.id} className="cursor-pointer" onClick={() => setDetail(o.id)}>
                      <TableCell>#{o.po_number}</TableCell><TableCell>{o.supplier_name}</TableCell>
                      <TableCell><Badge className={statusClass[o.status]}>{STATUS_LABEL[o.status]}</Badge>{o.late && <Badge variant="destructive" className="ml-1">Late</Badge>}</TableCell>
                      <TableCell>{o.ordered_at}</TableCell><TableCell>{o.expected_at ?? '—'}</TableCell>
                      <TableCell className="text-right">{o.units}</TableCell><TableCell className="text-right">{taka(o.total)}</TableCell><TableCell className="text-right">{taka(o.paid)}</TableCell>
                    </TableRow>
                  ))}
                  {data.orders.length === 0 && <TableRow><TableCell colSpan={8} className="text-center text-muted-foreground py-8">{suppliers.length === 0 ? 'Add a supplier first, then create your first purchase order.' : 'No purchase orders yet.'}</TableCell></TableRow>}
                </TableBody>
              </Table>
            </CardContent></Card>
          </TabsContent>
          <TabsContent value="suppliers">
            <div className="mb-3"><Button variant="outline" className="gap-1.5" onClick={() => setSupplier({})}><Plus className="h-4 w-4" />Add supplier</Button></div>
            <Card><CardContent className="p-0 overflow-x-auto">
              <Table>
                <TableHeader><TableRow><TableHead>Name</TableHead><TableHead>Phone</TableHead><TableHead className="text-right">Received</TableHead><TableHead className="text-right">Paid</TableHead><TableHead className="text-right">Owed</TableHead><TableHead /></TableRow></TableHeader>
                <TableBody>
                  {suppliers.map((s) => (
                    <TableRow key={s.id}>
                      <TableCell>{s.name}{!s.is_active && <Badge variant="outline" className="ml-2">Inactive</Badge>}</TableCell><TableCell>{s.phone ?? '—'}</TableCell>
                      <TableCell className="text-right">{taka(s.received_total)}</TableCell><TableCell className="text-right">{taka(s.paid_total)}</TableCell>
                      <TableCell className={`text-right font-medium ${s.due > 0 ? 'text-destructive' : ''}`}>{taka(s.due)}</TableCell>
                      <TableCell className="text-right whitespace-nowrap">
                        <Button size="sm" variant="ghost" onClick={() => setPaying(s)}>Pay</Button>
                        <Button size="sm" variant="ghost" onClick={() => setSupplier(s)}><Pencil className="h-4 w-4" /></Button>
                      </TableCell>
                    </TableRow>
                  ))}
                  {suppliers.length === 0 && <TableRow><TableCell colSpan={6} className="text-center text-muted-foreground py-8">No suppliers yet.</TableCell></TableRow>}
                </TableBody>
              </Table>
            </CardContent></Card>
          </TabsContent>
        </Tabs>
      )}

      {orderDialog && <OrderDialog key={orderDialog.edit ?? 'new'} open suppliers={suppliers} editId={orderDialog.edit} onClose={() => setOrderDialog(null)} />}
      <DetailDialog id={detail} onClose={() => setDetail(null)} onEdit={(id) => { setDetail(null); setOrderDialog({ edit: id }); }} />
      <SupplierDialog supplier={supplier} onClose={() => setSupplier(null)} />
      <PaySupplierDialog key={paying?.id ?? 'none'} supplier={paying} onClose={() => setPaying(null)} />
    </AdminLayout>
  );
}
