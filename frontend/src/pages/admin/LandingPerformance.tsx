import { useState } from 'react';
import { useQuery } from '@tanstack/react-query';
import AbTests from '@/components/landing/editor/AbTests';
import { Loader2 } from 'lucide-react';
import AdminLayout from '@/components/admin/AdminLayout';
import AdminPageHeader from '@/components/admin/AdminPageHeader';
import { Card, CardContent } from '@/components/ui/card';
import { Button } from '@/components/ui/button';
import { landingApi } from '@/lib/landingPages';
import { bnTaka } from '@/lib/bnNumber';

const RANGES = [{ d: 7, label: '7 days' }, { d: 30, label: '30 days' }, { d: 90, label: '90 days' }, { d: 0, label: 'All time' }];

/** Visits, orders and revenue for each landing page. Orders are matched by the page address saved on the order. */
export default function LandingPerformance() {
  const [days, setDays] = useState(30);
  const { data, isLoading, error } = useQuery({ queryKey: ['admin-landing-stats', days], queryFn: () => landingApi.stats(days) });
  const rows = data?.pages ?? [];
  const sum = (k: 'views' | 'orders' | 'revenue') => rows.reduce((s, r) => s + Number(r[k] || 0), 0);
  const views = sum('views'), orders = sum('orders');
  return (
    <AdminLayout>
      <AdminPageHeader title="Landing page performance" description="Visits and orders that came through each page. Cancelled orders are counted separately and left out of revenue.">
        <div className="flex gap-1">{RANGES.map((r) => <Button key={r.d} size="sm" variant={days === r.d ? 'default' : 'outline'} onClick={() => setDays(r.d)}>{r.label}</Button>)}</div>
      </AdminPageHeader>
      {isLoading ? <Loader2 className="mx-auto mt-10 h-6 w-6 animate-spin" /> : error ? <p className="text-destructive">{(error as Error).message}</p> : (
        <>
          <div className="mb-4 grid grid-cols-2 gap-3 md:grid-cols-4">
            {[['Visits', views.toLocaleString()], ['Orders', orders.toLocaleString()], ['Conversion', views ? `${((orders / views) * 100).toFixed(1)}%` : '-'], ['Revenue', bnTaka(sum('revenue'))]].map(([k, v]) => (
              <Card key={k}><CardContent className="p-4"><p className="text-xs text-muted-foreground">{k}</p><p className="text-xl font-bold">{v}</p></CardContent></Card>))}
          </div>
          {rows.length === 0 ? <Card><CardContent className="py-10 text-center text-muted-foreground">No landing pages yet.</CardContent></Card> : (
            <Card><CardContent className="overflow-x-auto p-0">
              <table className="w-full text-sm">
                <thead><tr className="border-b text-left text-xs text-muted-foreground"><th className="p-3">Page</th><th className="p-3 text-right">Visits</th><th className="p-3 text-right">Orders</th><th className="p-3 text-right">Conversion</th><th className="p-3 text-right">Delivered</th><th className="p-3 text-right">Cancelled</th><th className="p-3 text-right">Revenue</th></tr></thead>
                <tbody>{rows.map((r) => (
                  <tr key={r.id} className="border-b last:border-0">
                    <td className="p-3"><p className="font-medium">{r.title}</p><p className="text-xs text-muted-foreground">/lp/{r.slug}{r.live ? '' : ' · not live'}</p></td>
                    <td className="p-3 text-right">{r.views}</td><td className="p-3 text-right">{r.orders}</td>
                    <td className="p-3 text-right">{r.views ? `${((r.orders / r.views) * 100).toFixed(1)}%` : '-'}</td>
                    <td className="p-3 text-right">{r.delivered}</td><td className="p-3 text-right">{r.cancelled}</td><td className="p-3 text-right font-medium">{bnTaka(Number(r.revenue))}</td>
                  </tr>))}</tbody>
              </table>
            </CardContent></Card>
          )}
          <AbTests rows={rows} />
          <p className="mt-3 text-xs text-muted-foreground">The 7, 30 and 90 day views use the daily visit log; “All time” also includes older visits.</p>
        </>
      )}
    </AdminLayout>
  );
}
