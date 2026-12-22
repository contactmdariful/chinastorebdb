import { useMemo, useState } from 'react';
import { useQuery } from '@tanstack/react-query';
import { Loader2 } from 'lucide-react';
import AdminLayout from '@/components/admin/AdminLayout';
import { supabase } from '@/integrations/supabase/client';
import { Card, CardContent } from '@/components/ui/card';
import { Input } from '@/components/ui/input';

type EventRow = { hour: number; event: string; source: string; sent: number; not_sent: number; product_page?: number; with_fbc?: number; with_ipv6?: number; flagged?: number };
type OrderRow = { hour: number; orders: number; incomplete: number };
type Stats = { day: string; events: EventRow[]; orders: OrderRow[]; waiting: number; last_sent_at: string | null };

const EVENTS = ['PageView', 'ViewContent', 'AddToCart', 'InitiateCheckout', 'CheckoutFormComplete', 'LandingPageView', 'TimeOnPage', 'ScrollDepth', 'VideoPlay', 'VideoProgress', 'Subscribe', 'OrderPlaced', 'Purchase'];
const dhakaToday = () => new Intl.DateTimeFormat('en-CA', { timeZone: 'Asia/Dhaka' }).format(new Date());

/**
 * Admin → Meta events: what our server sent to Meta (Conversions API) per Dhaka hour, next to the orders that
 * came in. The browser Pixel's own copies go straight to Meta and are not counted here.
 */
const MetaEvents = () => {
  const [day, setDay] = useState(dhakaToday());
  const { data, isLoading, error } = useQuery({
    queryKey: ['admin-meta-event-stats', day],
    refetchInterval: 60_000,
    queryFn: async () => {
      const { data, error } = await supabase.rpc('admin_meta_event_stats' as never, { _day: day } as never);
      if (error) throw error;
      return data as unknown as Stats;
    },
  });

  const table = useMemo(() => {
    const rows = Array.from({ length: 24 }, (_, hour) => ({ hour, cells: {} as Record<string, number>, failed: 0, orders: 0, incomplete: 0 }));
    for (const e of data?.events ?? []) {
      rows[e.hour].cells[e.event] = (rows[e.hour].cells[e.event] ?? 0) + e.sent;
      rows[e.hour].failed += e.not_sent;
    }
    for (const o of data?.orders ?? []) { rows[o.hour].orders = o.orders; rows[o.hour].incomplete = o.incomplete; }
    return rows;
  }, [data]);
  const total = (k: string) => table.reduce((n, r) => n + (r.cells[k] ?? 0), 0);
  const ev = data?.events ?? [];
  const sum = (f: (e: EventRow) => number) => ev.reduce((n, e) => n + f(e), 0);
  // Product-page PageViews only: ViewContent fires on product pages, so this is the ratio that should be ~100%.
  const productPv = sum((e) => (e.event === 'PageView' ? e.product_page ?? 0 : 0));
  const vc = total('ViewContent');
  const checked = sum((e) => e.flagged ?? 0);
  const pct = (n: number, d: number) => (d ? `${Math.round((n / d) * 100)}%` : '—');

  return (
    <AdminLayout>
      <div className="space-y-4">
        <div className="flex flex-wrap items-end justify-between gap-3">
          <div>
            <h1 className="text-2xl font-bold">Meta events</h1>
            <p className="font-bangla text-sm text-muted-foreground">সার্ভার থেকে Meta-তে যাওয়া ইভেন্ট, ঘণ্টা অনুযায়ী (বাংলাদেশ সময়), পাশে ওই ঘণ্টার অর্ডার। প্রতি মিনিটে নিজে থেকে আপডেট হয়।</p>
          </div>
          <Input type="date" value={day} max={dhakaToday()} onChange={(e) => e.target.value && setDay(e.target.value)} className="w-44" aria-label="Day" />
        </div>
        {isLoading ? (
          <div className="flex justify-center py-12"><Loader2 className="h-6 w-6 animate-spin" /></div>
        ) : error ? (
          <p className="text-destructive">Could not load: {(error as Error).message}</p>
        ) : (
          <>
            <div className="grid grid-cols-1 gap-3 sm:grid-cols-3 lg:grid-cols-5">
              <Card><CardContent className="p-4"><p className="text-sm text-muted-foreground">Product page: ViewContent ÷ PageView</p><p className="text-2xl font-bold" data-product-vc-ratio>{pct(vc, productPv)}</p><p className="text-xs text-muted-foreground">{vc} / {productPv} · target 90%+</p></CardContent></Card>
              <Card><CardContent className="p-4"><p className="text-sm text-muted-foreground">Events with fbc (ad click)</p><p className="text-2xl font-bold">{pct(sum((e) => e.with_fbc ?? 0), checked)}</p></CardContent></Card>
              <Card><CardContent className="p-4"><p className="text-sm text-muted-foreground">Events with IPv6</p><p className="text-2xl font-bold">{pct(sum((e) => e.with_ipv6 ?? 0), checked)}</p></CardContent></Card>
              <Card><CardContent className="p-4"><p className="text-sm text-muted-foreground">Waiting to send</p><p className="text-2xl font-bold">{data?.waiting ?? 0}</p></CardContent></Card>
              <Card><CardContent className="p-4"><p className="text-sm text-muted-foreground">Last sent</p><p className="text-lg font-semibold">{data?.last_sent_at ? new Date(data.last_sent_at.replace(' ', 'T') + 'Z').toLocaleString('en-GB', { timeZone: 'Asia/Dhaka' }) : '—'}</p></CardContent></Card>
            </div>
            <Card>
              <CardContent className="overflow-x-auto p-0">
                <table className="w-full min-w-[760px] text-sm" data-meta-event-table>
                  <thead className="bg-muted/50 text-left">
                    <tr>
                      <th className="px-3 py-2">Hour</th>
                      {EVENTS.map((e) => <th key={e} className="px-3 py-2 text-right">{e}</th>)}
                      <th className="px-3 py-2 text-right">Not sent</th>
                      <th className="px-3 py-2 text-right">Orders</th>
                      <th className="px-3 py-2 text-right">Incomplete</th>
                    </tr>
                  </thead>
                  <tbody>
                    {table.map((r) => (
                      <tr key={r.hour} className="border-t">
                        <td className="px-3 py-1.5 tabular-nums">{String(r.hour).padStart(2, '0')}:00</td>
                        {EVENTS.map((e) => <td key={e} className="px-3 py-1.5 text-right tabular-nums">{r.cells[e] ?? ''}</td>)}
                        <td className={`px-3 py-1.5 text-right tabular-nums ${r.failed ? 'font-semibold text-destructive' : ''}`}>{r.failed || ''}</td>
                        <td className="px-3 py-1.5 text-right tabular-nums font-semibold">{r.orders || ''}</td>
                        <td className="px-3 py-1.5 text-right tabular-nums">{r.incomplete || ''}</td>
                      </tr>
                    ))}
                    <tr className="border-t bg-muted/30 font-semibold">
                      <td className="px-3 py-2">Total</td>
                      {EVENTS.map((e) => <td key={e} className="px-3 py-2 text-right tabular-nums">{total(e)}</td>)}
                      <td className="px-3 py-2 text-right tabular-nums">{table.reduce((n, r) => n + r.failed, 0)}</td>
                      <td className="px-3 py-2 text-right tabular-nums">{table.reduce((n, r) => n + r.orders, 0)}</td>
                      <td className="px-3 py-2 text-right tabular-nums">{table.reduce((n, r) => n + r.incomplete, 0)}</td>
                    </tr>
                  </tbody>
                </table>
              </CardContent>
            </Card>
            <p className="font-bangla text-xs text-muted-foreground">ব্রাউজার Pixel-এর কপি সরাসরি Meta-তে যায়, তাই এখানে গোনা হয় না। প্রতিটা ইভেন্টের সার্ভার কপি এখানে দেখা যায়। হঠাৎ কোনো কলাম শূন্য হলে বা "Not sent" বাড়লে ট্র্যাকিংয়ে সমস্যা।</p>
          </>
        )}
      </div>
    </AdminLayout>
  );
};

export default MetaEvents;
