import { Link } from 'react-router-dom';
import { ImageOff } from 'lucide-react';
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card';
import { Skeleton } from '@/components/ui/skeleton';
import { getOptimizedImageUrl } from '@/lib/imageUtils';
import type { BestSeller, DashboardAnalytics } from '@/hooks/useDashboardAnalytics';

const Bar = ({ pct }: { pct: number }) => (
  <div className="h-2 w-full overflow-hidden rounded-full bg-muted">
    <div className="h-full rounded-full bg-primary transition-[width]" style={{ width: `${Math.max(pct, pct > 0 ? 2 : 0)}%` }} />
  </div>
);

/** Checkout started → placed → confirmed → delivered, each step as a share of the first. */
export function OrderFunnel({ data, loading, periodLabel }: { data?: DashboardAnalytics; loading: boolean; periodLabel: string }) {
  const steps = data?.funnel || [];
  const top = steps[0]?.value || 0;
  return (
    <Card className="h-full">
      <CardHeader className="p-4 pb-3 sm:p-6 sm:pb-3">
        <CardTitle className="text-base">Order Funnel</CardTitle>
        <p className="text-xs text-muted-foreground">{periodLabel}</p>
      </CardHeader>
      <CardContent className="space-y-3 p-4 pt-0 sm:p-6 sm:pt-0">
        {loading && !data ? <Skeleton className="h-40 w-full" /> : steps.map((s, i) => {
          const pct = top ? Math.round((s.value / top) * 100) : 0;
          const prev = i > 0 ? steps[i - 1].value : 0;
          return (
            <div key={s.key} className="space-y-1.5">
              <div className="flex items-baseline justify-between gap-2 text-sm">
                <span>{s.label}</span>
                <span className="tabular-nums"><span className="font-semibold">{s.value.toLocaleString()}</span>
                  <span className="ml-1.5 text-xs text-muted-foreground">{pct}%</span></span>
              </div>
              <Bar pct={pct} />
              {i > 0 && prev > 0 && <p className="text-[11px] text-muted-foreground">{Math.round((s.value / prev) * 100)}% of previous step</p>}
            </div>
          );
        })}
      </CardContent>
    </Card>
  );
}

/** Where placed orders came from (ad click id, saved source, or utm_source). */
export function OrderSources({ data, loading, periodLabel }: { data?: DashboardAnalytics; loading: boolean; periodLabel: string }) {
  const rows = data?.sources || [];
  const total = rows.reduce((s, r) => s + r.value, 0);
  const shown = rows.slice(0, 6);
  const other = rows.slice(6).reduce((s, r) => s + r.value, 0);
  if (other) shown.push({ label: 'Other', value: other });
  return (
    <Card className="h-full">
      <CardHeader className="p-4 pb-3 sm:p-6 sm:pb-3">
        <CardTitle className="text-base">Order Sources</CardTitle>
        <p className="text-xs text-muted-foreground">Placed orders · {periodLabel}</p>
      </CardHeader>
      <CardContent className="space-y-3 p-4 pt-0 sm:p-6 sm:pt-0">
        {loading && !data ? <Skeleton className="h-40 w-full" /> : total === 0 ? (
          <p className="py-10 text-center text-sm text-muted-foreground">No orders in this period</p>
        ) : shown.map((r) => {
          const pct = Math.round((r.value / total) * 100);
          return (
            <div key={r.label} className="space-y-1.5">
              <div className="flex items-baseline justify-between gap-2 text-sm">
                <span className="truncate">{r.label}</span>
                <span className="tabular-nums"><span className="font-semibold">{r.value}</span>
                  <span className="ml-1.5 text-xs text-muted-foreground">{pct}%</span></span>
              </div>
              <Bar pct={pct} />
            </div>
          );
        })}
      </CardContent>
    </Card>
  );
}

export function BestSellers({ rows, loading, periodLabel }: { rows?: BestSeller[]; loading: boolean; periodLabel: string }) {
  return (
    <Card className="h-full">
      <CardHeader className="flex-row items-start justify-between space-y-0 p-4 pb-3 sm:p-6 sm:pb-3">
        <div>
          <CardTitle className="text-base">Best Selling Products</CardTitle>
          <p className="text-xs text-muted-foreground">Units sold · {periodLabel}</p>
        </div>
        <Link to="/admin/products" className="text-xs font-medium text-primary hover:underline">View all</Link>
      </CardHeader>
      <CardContent className="p-4 pt-0 sm:p-6 sm:pt-0">
        {loading && !rows ? <Skeleton className="h-48 w-full" /> : !rows?.length ? (
          <p className="py-10 text-center text-sm text-muted-foreground">No sales in this period</p>
        ) : (
          <ul className="space-y-3">
            {rows.map((p, i) => (
              <li key={p.productId}>
                <Link to={`/admin/products/${p.productId}/edit`} className="flex items-center gap-3 rounded-md p-1 hover:bg-muted">
                  <span className="w-4 text-xs font-semibold text-muted-foreground">{i + 1}</span>
                  {p.imageUrl ? (
                    <img src={getOptimizedImageUrl(p.imageUrl, 96)} alt="" loading="lazy" className="h-11 w-11 shrink-0 rounded-md border object-cover" />
                  ) : (
                    <span className="flex h-11 w-11 shrink-0 items-center justify-center rounded-md border bg-muted"><ImageOff className="h-4 w-4 text-muted-foreground" /></span>
                  )}
                  <span className="min-w-0 flex-1">
                    <span className="block truncate text-sm font-medium">{p.name}</span>
                    <span className="block text-xs text-muted-foreground">৳{Math.round(p.revenue).toLocaleString()}</span>
                  </span>
                  <span className="text-right text-sm font-semibold tabular-nums">{p.quantity}<span className="ml-1 text-xs font-normal text-muted-foreground">sold</span></span>
                </Link>
              </li>
            ))}
          </ul>
        )}
      </CardContent>
    </Card>
  );
}
