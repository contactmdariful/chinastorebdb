import { ArrowDownRight, ArrowUpRight, Minus } from 'lucide-react';
import type { LucideIcon } from 'lucide-react';
import { Card, CardContent } from '@/components/ui/card';
import { Skeleton } from '@/components/ui/skeleton';
import { cn } from '@/lib/utils';
import type { Kpi } from '@/hooks/useDashboardAnalytics';

/** Small trend line (no axes) for a KPI card; plain SVG so it costs nothing to load. */
function Sparkline({ values, label }: { values: number[]; label: string }) {
  const w = 120;
  const h = 36;
  if (values.length < 2) return null;
  const max = Math.max(...values);
  const min = Math.min(...values);
  const span = max - min || 1;
  const pts = values.map((v, i) => [(i / (values.length - 1)) * w, h - 2 - ((v - min) / span) * (h - 4)] as const);
  const line = pts.map(([x, y], i) => `${i ? 'L' : 'M'}${x.toFixed(1)},${y.toFixed(1)}`).join(' ');
  return (
    <svg viewBox={`0 0 ${w} ${h}`} className="hidden h-8 w-24 shrink-0 overflow-visible min-[420px]:block" role="img" aria-label={`${label} trend`} preserveAspectRatio="none">
      <path d={`${line} L${w},${h} L0,${h} Z`} fill="hsl(var(--primary) / 0.10)" />
      <path d={line} fill="none" stroke="hsl(var(--primary))" strokeWidth={2} strokeLinecap="round" strokeLinejoin="round" vectorEffect="non-scaling-stroke" />
    </svg>
  );
}

interface KpiCardProps {
  title: string;
  icon: LucideIcon;
  kpi?: Kpi;
  format: (n: number) => string;
  loading?: boolean;
  /** e.g. "vs prev. 30 days" or "vs yesterday". */
  compareText: string;
  /** Unit after the change number ("%", or " pts" for a rate). */
  changeUnit?: string;
  /** Small line under the number, e.g. the average order value. */
  hint?: string;
}

/** Headline number with % change vs the previous period and a daily sparkline. */
export default function KpiCard({ title, icon: Icon, kpi, format, loading, compareText, changeUnit = '%', hint }: KpiCardProps) {
  const change = kpi?.change;
  const up = change != null && change > 0;
  const down = change != null && change < 0;
  const TrendIcon = up ? ArrowUpRight : down ? ArrowDownRight : Minus;
  return (
    <Card className="overflow-hidden transition-shadow hover:shadow-md">
      <CardContent className="p-3 sm:p-5">
        <div className="flex items-center justify-between gap-2">
          <p className="text-xs font-medium text-muted-foreground sm:text-sm">{title}</p>
          <span className="flex h-8 w-8 items-center justify-center rounded-lg bg-primary/10 text-primary sm:h-9 sm:w-9"><Icon className="h-4 w-4 sm:h-[18px] sm:w-[18px]" /></span>
        </div>
        {loading || !kpi ? (
          <div className="mt-3 space-y-2"><Skeleton className="h-8 w-28" /><Skeleton className="h-4 w-36" /></div>
        ) : (
          <div className="mt-2">
            <p className="text-xl font-bold tracking-tight tabular-nums sm:text-[26px]">{format(kpi.value)}</p>
            {hint && <p className="text-xs text-muted-foreground">{hint}</p>}
            <div className="mt-1.5 flex items-end justify-between gap-3">
              <p className="flex min-w-0 flex-wrap items-center gap-x-1.5 gap-y-0.5 text-xs text-muted-foreground">
                <span className={cn('inline-flex items-center gap-0.5 rounded px-1 py-0.5 font-semibold',
                  up && 'bg-emerald-100 text-emerald-700 dark:bg-emerald-950 dark:text-emerald-300',
                  down && 'bg-red-100 text-red-700 dark:bg-red-950 dark:text-red-300',
                  !up && !down && 'bg-muted text-muted-foreground')}>
                  <TrendIcon className="h-3 w-3" aria-hidden />
                  {change == null ? 'new' : `${Math.abs(change)}${changeUnit}`}
                </span>
                <span className="whitespace-nowrap">{compareText}</span>
              </p>
              <Sparkline values={kpi.series} label={title} />
            </div>
          </div>
        )}
      </CardContent>
    </Card>
  );
}
