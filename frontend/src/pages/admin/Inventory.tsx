import { useState } from 'react';
import { useQuery, useMutation, useQueryClient } from '@tanstack/react-query';
import { Link } from 'react-router-dom';
import { supabase } from '@/integrations/supabase/client';
import AdminLayout from '@/components/admin/AdminLayout';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Badge } from '@/components/ui/badge';
import { Textarea } from '@/components/ui/textarea';
import { Label } from '@/components/ui/label';
import { Card, CardContent } from '@/components/ui/card';
import { Dialog, DialogContent, DialogHeader, DialogTitle, DialogFooter } from '@/components/ui/dialog';
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@/components/ui/select';
import { Tabs, TabsContent, TabsList, TabsTrigger } from '@/components/ui/tabs';
import { useToast } from '@/hooks/use-toast';
import { Search, Plus, Minus, History, Loader2, RefreshCw, Bell, Download, PackageCheck } from 'lucide-react';
import { format } from '@/lib/bdDate';
import InventoryAnalytics from '@/components/admin/InventoryAnalytics';
import ReturnInspectionCard from '@/components/admin/ReturnInspectionCard';
import { LOW_STOCK, REASON_LABEL, matchesStock, toCsv, totals, type InventoryRow, type Movement, type ReturnRow, type StockFilter } from '@/lib/inventory';

type Mode = 'add' | 'subtract' | 'set';
const MODE_TITLE: Record<Mode, string> = { add: 'স্টক ইন (মাল যোগ)', subtract: 'স্টক আউট (মাল বাদ)', set: 'গুনে স্টক ঠিক করুন' };
const REASONS: Record<Mode, string[]> = { add: ['restock', 'returned', 'correction', 'other'], subtract: ['damaged', 'lost', 'correction', 'other'], set: ['correction', 'restock', 'other'] };

const rpc = async <T,>(name: string, args: Record<string, unknown> = {}) => {
  const { data, error } = await supabase.rpc(name as never, args as never);
  if (error) throw error;
  return data as unknown as T;
};

const variantLabel = (r: { size: string | null; color: string | null }) => [r.size, r.color].filter(Boolean).join(' / ');

const MovementList = ({ items, loading }: { items?: Movement[]; loading: boolean }) => {
  if (loading) return <Loader2 className="h-6 w-6 animate-spin mx-auto my-8" />;
  if (!items?.length) return <p className="text-center text-muted-foreground py-8">কোনো হিস্ট্রি নেই</p>;
  return (
    <div className="space-y-2">
      {items.map((m) => (
        <div key={m.id} className="flex items-start gap-3 rounded-lg border p-3">
          <span className={`w-12 shrink-0 text-lg font-bold ${(m.adjustment ?? 0) >= 0 ? 'text-green-600' : 'text-red-600'}`}>
            {(m.adjustment ?? 0) > 0 ? '+' : ''}{m.adjustment}
          </span>
          <div className="min-w-0 flex-1">
            <div className="text-sm font-medium">{m.name ?? 'Product'} {variantLabel(m)}</div>
            <div className="text-xs text-muted-foreground">
              {REASON_LABEL[m.reason ?? ''] ?? m.reason} · {m.previous_stock} → {m.new_stock}{m.notes ? ` · ${m.notes}` : ''}
            </div>
          </div>
          <div className="shrink-0 text-xs text-muted-foreground">{format(new Date(m.created_at), 'dd MMM, HH:mm')}</div>
        </div>
      ))}
    </div>
  );
};

/** Receive a returned parcel without leaving Inventory: loads the order and shows the same card as the order page. */
const ReceiveDialog = ({ orderId, onClose }: { orderId: string; onClose: () => void }) => {
  const { data } = useQuery({
    queryKey: ['order', orderId, 'receive'],
    queryFn: async () => {
      const [o, i] = await Promise.all([
        supabase.from('orders').select('*').eq('id', orderId).single(),
        supabase.from('order_items').select('*').eq('order_id', orderId),
      ]);
      if (o.error) throw o.error;
      if (i.error) throw i.error;
      return { order: o.data as any, items: i.data as any[] };
    },
  });
  return (
    <Dialog open onOpenChange={(open) => !open && onClose()}>
      <DialogContent className="max-h-[90vh] overflow-y-auto">
        <DialogHeader><DialogTitle>রিটার্ন রিসিভ {data ? `#${data.order.order_number}` : ''}</DialogTitle></DialogHeader>
        {data ? (
          <ReturnInspectionCard orderId={orderId} status={data.order.status} total={Number(data.order.total ?? 0)}
            collected={data.order.cod_collected == null ? null : Number(data.order.cod_collected)}
            advancePaid={data.order.advance_payment_status === 'paid' ? Number(data.order.advance_payment_amount ?? 0) : 0}
            items={data.items} />
        ) : <Loader2 className="h-6 w-6 animate-spin mx-auto my-8" />}
      </DialogContent>
    </Dialog>
  );
};

type ListKind = 'confirmed' | 'pending' | 'in_courier' | 'returning';
const LISTS: [ListKind, string][] = [
  ['confirmed', 'কনফার্ম, শিপ বাকি'], ['pending', 'পেন্ডিং, শিপ বাকি'], ['in_courier', 'ইন ট্রানজিট'], ['returning', 'রিটার্ন আসছে (রিসিভ বাকি)'],
];
interface StockOrder { order_id: string; order_number: number | string | null; customer_name: string | null; customer_phone: string | null; quantity: number; created_at: string; trashed: boolean }

/** "দেখুন": the orders behind one number. */
const OrdersDialog = ({ row, kind, onClose }: { row: InventoryRow; kind: ListKind; onClose: () => void }) => {
  const { data, isLoading, error } = useQuery({
    queryKey: ['admin-stock-orders', row.variant_id, kind],
    queryFn: () => rpc<StockOrder[]>('admin_stock_orders', { _variant_id: row.variant_id, _kind: kind }),
  });
  return (
    <Dialog open onOpenChange={(open) => !open && onClose()}>
      <DialogContent className="max-h-[90vh] overflow-y-auto">
        <DialogHeader><DialogTitle>{LISTS.find(([k]) => k === kind)?.[1]}: {row.name} {variantLabel(row)}</DialogTitle></DialogHeader>
        {isLoading ? <Loader2 className="h-6 w-6 animate-spin mx-auto my-8" />
          : error ? <p className="text-center text-destructive py-8">লোড হয়নি</p>
          : !data?.length ? <p className="text-center text-muted-foreground py-8">কোনো অর্ডার নেই</p>
          : data.map((o) => (
            <div key={o.order_id} className="rounded-lg border p-3 text-sm">
              <div className="font-medium">
                <Link className="underline" to={`/admin/orders?q=${o.order_number}`}>#{o.order_number}</Link> · {o.quantity}টি
                {o.trashed && <Badge variant="secondary" className="ml-2">ট্র্যাশে</Badge>}
              </div>
              <div className="text-muted-foreground">{o.customer_name} · {o.customer_phone} · {format(new Date(o.created_at), 'dd MMM')}</div>
            </div>
          ))}
      </DialogContent>
    </Dialog>
  );
};

const Inventory = () => {
  const [viewing, setViewing] = useState<{ row: InventoryRow; kind: ListKind } | null>(null);
  const [search, setSearch] = useState('');
  // ?filter=low|out opens the list already filtered (dashboard Stock card).
  const [stockFilter, setStockFilter] = useState<StockFilter>(() => {
    const f = new URLSearchParams(window.location.search).get('filter');
    return f === 'low' || f === 'out' ? f : 'all';
  });
  const [adjust, setAdjust] = useState<{ row: InventoryRow; mode: Mode } | null>(null);
  const [value, setValue] = useState('');
  const [reason, setReason] = useState('');
  const [notes, setNotes] = useState('');
  const [historyOf, setHistoryOf] = useState<InventoryRow | null>(null);
  const [receiving, setReceiving] = useState<string | null>(null);
  const [tab, setTab] = useState('stock');
  const [isSendingAlert, setIsSendingAlert] = useState(false);
  const { toast } = useToast();
  const queryClient = useQueryClient();

  const { data, isLoading } = useQuery({
    queryKey: ['admin-inventory'],
    queryFn: () => rpc<{ variants: InventoryRow[]; returns: ReturnRow[] }>('admin_inventory'),
  });
  const rows = data?.variants ?? [];
  const returns = data?.returns ?? [];
  const sum = totals(rows);
  const shown = rows.filter((r) => matchesStock(r, stockFilter, search));

  const movements = useQuery({
    queryKey: ['stock-movements', historyOf?.variant_id ?? 'all'],
    queryFn: () => rpc<Movement[]>('admin_stock_movements', { _variant_id: historyOf?.variant_id ?? null, _limit: 200 }),
    enabled: !!historyOf || tab === 'history',
  });

  const save = useMutation({
    mutationFn: () => rpc<{ on_hand: number; change: number }>('admin_adjust_stock', {
      _variant_id: adjust!.row.variant_id, _mode: adjust!.mode, _quantity: Number(value), _reason: reason, _notes: notes.trim() || null,
    }),
    onSuccess: (out) => {
      for (const key of ['admin-inventory', 'stock-movements', 'admin-low-stock', 'inventory-stock-analytics']) {
        queryClient.invalidateQueries({ queryKey: [key] });
      }
      toast({ title: 'স্টক আপডেট হয়েছে', description: `গুদামে এখন ${out.on_hand}টি` });
      setAdjust(null);
    },
    onError: (error) => toast({ title: 'স্টক আপডেট হয়নি', description: error.message, variant: 'destructive' }),
  });

  const open = (row: InventoryRow, mode: Mode) => {
    setValue('');
    setNotes('');
    setReason(REASONS[mode][0]);
    setAdjust({ row, mode });
  };

  const exportCsv = () => {
    const url = URL.createObjectURL(new Blob(['\ufeff' + toCsv(shown)], { type: 'text/csv;charset=utf-8' }));
    const a = document.createElement('a');
    a.href = url;
    a.download = `inventory-${new Date().toISOString().slice(0, 10)}.csv`;
    a.click();
    URL.revokeObjectURL(url);
  };

  const handleSendLowStockAlert = async () => {
    setIsSendingAlert(true);
    try {
      const { data, error } = await supabase.functions.invoke('low-stock-notification', {
        body: {},
      });

      if (error) throw error;

      if (data?.success) {
        toast({
          title: 'Low stock alert sent',
          description: `Found ${data.criticalCount} critical and ${data.lowStockCount} low stock items`,
        });
      } else {
        toast({
          title: 'Alert check completed',
          description: data?.message || 'No alerts to send',
        });
      }
    } catch (error) {
      toast({
        title: 'Error sending alert',
        description: error instanceof Error ? error.message : 'Check Settings > Inventory Alerts for configuration',
        variant: 'destructive',
      });
    } finally {
      setIsSendingAlert(false);
    }
  };

  const qty = Number(value);
  const after = adjust ? (adjust.mode === 'add' ? adjust.row.on_hand + qty : adjust.mode === 'subtract' ? adjust.row.on_hand - qty : qty) : 0;
  const valid = value !== '' && Number.isInteger(qty) && qty >= 0 && (adjust?.mode === 'set' || qty > 0) && after >= 0;

  const stats: [string, string | number, string?][] = [
    ['স্টকে আছে', sum.onHand, `${rows.length} SKU`],
    ['কনফার্ম, শিপ বাকি', sum.confirmed, 'স্টকের ভেতরেই'],
    ['পেন্ডিং, শিপ বাকি', sum.pending, 'স্টকের ভেতরেই'],
    ['ইন ট্রানজিট', sum.inCourier, 'Delivery বাকি'],
    ['রিটার্ন রিসিভ বাকি', sum.returning, `${returns.length}টি অর্ডার`],
    ['স্টকের ক্রয়মূল্য', `৳${Math.round(sum.value).toLocaleString('en-US')}`, sum.noCost ? `${sum.noCost}টির ক্রয়মূল্য নেই` : 'গুদামের মাল'],
    ['বিক্রিযোগ্য শেষ', sum.out, `কম (≤${LOW_STOCK}): ${sum.low}`],
    ['নষ্ট রিটার্ন', sum.damaged, 'স্টকে যোগ হয়নি'],
  ];

  return (
    <AdminLayout>
      <div className="space-y-5">
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
          <div>
            <h2 className="text-2xl font-bold tracking-tight">Inventory Management</h2>
            <p className="text-sm text-muted-foreground">
              অর্ডার Ship হলে তবেই স্টক কমে। রিটার্ন বা ক্যানসেলের মাল রিসিভ করলে তবেই স্টকে ফেরে।
            </p>
          </div>
          <div className="flex gap-2">
            <Button variant="outline" onClick={exportCsv} disabled={!shown.length}><Download className="mr-2 h-4 w-4" />CSV</Button>
            <Button variant="outline" onClick={handleSendLowStockAlert} disabled={isSendingAlert || sum.low + sum.out === 0}>
              {isSendingAlert ? <Loader2 className="mr-2 h-4 w-4 animate-spin" /> : <Bell className="mr-2 h-4 w-4" />}
              Send Stock Alert
            </Button>
          </div>
        </div>

        <div className="grid gap-3 grid-cols-2 md:grid-cols-4">
          {stats.map(([label, n, hint]) => (
            <Card key={label}>
              <CardContent className="p-3">
                <div className="text-xs text-muted-foreground">{label}</div>
                <div className="text-xl font-bold break-words">{n}</div>
                <div className="text-[11px] text-muted-foreground">{hint}</div>
              </CardContent>
            </Card>
          ))}
        </div>

        <Tabs value={tab} onValueChange={setTab} className="space-y-4">
          <TabsList className="h-auto flex-wrap justify-start">
            <TabsTrigger value="stock">Stock</TabsTrigger>
            <TabsTrigger value="returns">রিটার্ন রিসিভ ({returns.length})</TabsTrigger>
            <TabsTrigger value="history">Stock History</TabsTrigger>
            <TabsTrigger value="analytics">Analytics</TabsTrigger>
          </TabsList>

          <TabsContent value="stock" className="space-y-3">
            <div className="flex gap-2">
              <div className="relative flex-1 max-w-sm">
                <Search className="absolute left-3 top-1/2 -translate-y-1/2 h-4 w-4 text-muted-foreground" />
                <Input placeholder="Search products..." value={search} onChange={(e) => setSearch(e.target.value)} className="pl-10" />
              </div>
              <Select value={stockFilter} onValueChange={(v) => setStockFilter(v as StockFilter)}>
                <SelectTrigger className="w-36"><SelectValue /></SelectTrigger>
                <SelectContent>
                  <SelectItem value="all">All Stock</SelectItem>
                  <SelectItem value="low">Low Stock</SelectItem>
                  <SelectItem value="out">Out of Stock</SelectItem>
                </SelectContent>
              </Select>
            </div>

            {isLoading ? <Loader2 className="h-6 w-6 animate-spin mx-auto my-8" /> : !shown.length ? (
              <p className="text-center py-8 text-muted-foreground">No products found</p>
            ) : shown.map((r) => (
              <Card key={r.variant_id}>
                <CardContent className="p-3 flex flex-col lg:flex-row lg:items-center gap-3">
                  <div className="flex-1 min-w-0">
                    <div className="font-medium">{r.name}</div>
                    <div className="flex flex-wrap items-center gap-2 text-xs text-muted-foreground">
                      {r.sku && <span>{r.sku}</span>}
                      {r.hex && <span className="h-3 w-3 rounded-full border" style={{ backgroundColor: r.hex }} />}
                      {variantLabel(r) && <span>{variantLabel(r)}</span>}
                      {r.available <= 0 ? <Badge variant="destructive">বিক্রিযোগ্য শেষ</Badge>
                        : r.available <= LOW_STOCK ? <Badge variant="secondary" className="bg-yellow-100 text-yellow-800">Low</Badge> : null}
                    </div>
                  </div>
                  <div className="space-y-1 lg:w-[24rem]">
                    <div className="flex items-baseline justify-between rounded-md bg-primary/10 px-2 py-1.5">
                      <span className="text-sm">স্টকে আছে</span>
                      <span className={`text-lg font-bold ${r.on_hand < 0 ? 'text-destructive' : ''}`}>{r.on_hand}</span>
                    </div>
                    {LISTS.map(([kind, label]) => (
                      <div key={kind} className="flex items-center gap-2 rounded-md bg-muted px-2 py-1 text-sm">
                        <span className="flex-1">{label}</span>
                        <span className="font-bold">{r[kind]}</span>
                        <button type="button" className="text-primary underline disabled:opacity-40" disabled={!r[kind]}
                          onClick={() => setViewing({ row: r, kind })}>দেখুন</button>
                      </div>
                    ))}
                    <div className={`px-2 text-xs ${r.available < 0 ? 'text-destructive' : 'text-muted-foreground'}`}>নতুন অর্ডারের জন্য খালি: {r.available}</div>
                  </div>
                  <div className="flex justify-end gap-1">
                    <Button variant="outline" size="icon" title="Stock in" onClick={() => open(r, 'add')}><Plus className="h-4 w-4 text-green-600" /></Button>
                    <Button variant="outline" size="icon" title="Stock out" disabled={r.on_hand <= 0} onClick={() => open(r, 'subtract')}><Minus className="h-4 w-4 text-red-600" /></Button>
                    <Button variant="outline" size="icon" title="Set counted stock" onClick={() => open(r, 'set')}><RefreshCw className="h-4 w-4" /></Button>
                    <Button variant="outline" size="icon" title="History" onClick={() => setHistoryOf(r)}><History className="h-4 w-4" /></Button>
                  </div>
                </CardContent>
              </Card>
            ))}
          </TabsContent>

          <TabsContent value="returns" className="space-y-3">
            <p className="text-sm text-muted-foreground">পার্সেল হাতে পাওয়ার পর রিসিভ করুন। ভালো মাল স্টকে যোগ হবে, নষ্ট মাল আলাদা থাকবে।</p>
            {!returns.length && <p className="text-center py-8 text-muted-foreground">রিসিভ বাকি কোনো রিটার্ন নেই</p>}
            {returns.map((o) => (
              <Card key={o.id}>
                <CardContent className="p-3 flex flex-col sm:flex-row sm:items-center gap-3">
                  <div className="flex-1 min-w-0">
                    <div className="font-medium">
                      <Link className="underline" to={`/admin/orders?q=${o.order_number}`}>#{o.order_number}</Link> · {o.customer_name} · {o.customer_phone}
                    </div>
                    <div className="text-sm text-muted-foreground">{o.items.map((i) => `${i.name} × ${i.quantity}`).join(', ')}</div>
                    <div className="mt-1 flex gap-1">
                      <Badge variant="outline">{o.status === 'partial_delivered' ? 'Partial Delivered' : o.status === 'cancelled' ? 'Cancelled' : 'Returned'}</Badge>
                      {o.return_status === 'expected' && <Badge variant="secondary">কুরিয়ার ফেরত পাঠাচ্ছে/দিয়েছে</Badge>}
                    </div>
                  </div>
                  <Button onClick={() => setReceiving(o.id)}><PackageCheck className="mr-2 h-4 w-4" />রিসিভ করুন</Button>
                </CardContent>
              </Card>
            ))}
          </TabsContent>

          <TabsContent value="history">
            <MovementList items={historyOf ? undefined : movements.data} loading={!historyOf && movements.isLoading} />
          </TabsContent>

          <TabsContent value="analytics" className="space-y-4">
            <InventoryAnalytics />
          </TabsContent>
        </Tabs>
      </div>

      <Dialog open={!!adjust} onOpenChange={(o) => !o && setAdjust(null)}>
        <DialogContent>
          {adjust && (
            <>
              <DialogHeader><DialogTitle>{MODE_TITLE[adjust.mode]}</DialogTitle></DialogHeader>
              <div className="rounded-lg bg-muted p-3 text-sm">
                <div className="font-medium">{adjust.row.name} {variantLabel(adjust.row)}</div>
                <div className="text-muted-foreground">গুদামে {adjust.row.on_hand} · অর্ডারে আটকে {adjust.row.reserved} · বিক্রিযোগ্য {adjust.row.available}</div>
              </div>
              <div className="space-y-2">
                <Label>{adjust.mode === 'set' ? 'গুদামে আসলে কয়টা আছে (গুনে লিখুন)' : 'কয়টা'}</Label>
                <Input type="number" inputMode="numeric" min={0} value={value} onChange={(e) => setValue(e.target.value)} />
                {value !== '' && <p className="text-sm text-muted-foreground">
                  {after < 0 ? 'গুদামে এত মাল নেই' : `গুদামে হবে ${after} · বিক্রিযোগ্য ${after - adjust.row.reserved}`}
                </p>}
              </div>
              <div className="space-y-2">
                <Label>কারণ</Label>
                <Select value={reason} onValueChange={setReason}>
                  <SelectTrigger><SelectValue /></SelectTrigger>
                  <SelectContent>{REASONS[adjust.mode].map((r) => <SelectItem key={r} value={r}>{REASON_LABEL[r]}</SelectItem>)}</SelectContent>
                </Select>
              </div>
              <div className="space-y-2">
                <Label>Note (সাপ্লায়ার, চালান ইত্যাদি)</Label>
                <Textarea value={notes} onChange={(e) => setNotes(e.target.value)} />
              </div>
              <DialogFooter>
                <Button variant="outline" onClick={() => setAdjust(null)}>Cancel</Button>
                <Button onClick={() => save.mutate()} disabled={!valid || save.isPending}>{save.isPending ? 'Saving...' : 'Save'}</Button>
              </DialogFooter>
            </>
          )}
        </DialogContent>
      </Dialog>

      <Dialog open={!!historyOf} onOpenChange={(o) => !o && setHistoryOf(null)}>
        <DialogContent className="max-w-2xl max-h-[90vh] overflow-y-auto">
          <DialogHeader><DialogTitle>Stock History: {historyOf?.name} {historyOf ? variantLabel(historyOf) : ''}</DialogTitle></DialogHeader>
          <MovementList items={movements.data} loading={movements.isLoading} />
        </DialogContent>
      </Dialog>

      {viewing && <OrdersDialog {...viewing} onClose={() => setViewing(null)} />}
      {receiving && <ReceiveDialog orderId={receiving} onClose={() => setReceiving(null)} />}
    </AdminLayout>
  );
};

export default Inventory;
