import { useMemo, useState } from 'react';
import { Link } from 'react-router-dom';
import type { DateRange } from '@/hooks/useReports';
import { taka, useFinanceBreakdown } from '@/hooks/useFinance';
import { groupAds, toGroup } from '@/lib/adProfit';
import { exportToCsv } from '@/lib/exportCsv';
import { exportToPdf } from '@/lib/exportPdf';
import { cn } from '@/lib/utils';
import ReportDateFilter from './ReportDateFilter';
import { Skeleton } from '@/components/ui/skeleton';
import { ToggleGroup, ToggleGroupItem } from '@/components/ui/toggle-group';
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from '@/components/ui/table';

const money = (n: number) => `${n < 0 ? '−' : ''}${taka(Math.abs(n))}`;

/** What each campaign / ad cost and what its delivered orders earned, so the profit after ads is clear. */
export default function AdsProfitTab({ dateRange, onDateChange }: { dateRange: DateRange; onDateChange: (r: DateRange) => void }) {
  const [by, setBy] = useState<'campaign' | 'ad'>('campaign');
  const [search, setSearch] = useState('');
  const { data, isLoading } = useFinanceBreakdown('ads', { startDate: dateRange.from, endDate: dateRange.to });
  const all = useMemo(() => data?.rows ?? [], [data]);
  const groups = useMemo(() => groupAds(all, by).filter((g) => g.name.toLowerCase().includes(search.trim().toLowerCase())), [all, by, search]);
  const total = toGroup('total', 'Total', all);

  return (
    <div className="space-y-4 report-print-area">
      <ReportDateFilter dateRange={dateRange} onDateChange={onDateChange} search={search} onSearchChange={setSearch} onExportPdf={() => exportToPdf('Ads profit')}
        onExport={() => exportToCsv(`ads-profit-by-${by}`, groups, [
          { key: 'name', label: by === 'ad' ? 'Ad' : 'Campaign' }, { key: 'spend', label: 'Ad spend' }, { key: 'placed', label: 'Orders placed' }, { key: 'delivered', label: 'Delivered' }, { key: 'returned', label: 'Returned' },
          { key: 'revenue', label: 'Revenue' }, { key: 'profit_before_ads', label: 'Profit before ads' }, { key: 'net_after_ads', label: 'Profit after ads' }, { key: 'roas', label: 'ROAS' }, { key: 'cost_per_delivered', label: 'Ad cost per delivered order' },
        ])} />
      {(data?.ad_spend_unconverted ?? 0) > 0 && (
        <p className="rounded-lg border border-amber-300 bg-amber-50 p-3 text-xs text-amber-900 dark:border-amber-700 dark:bg-amber-950/30 dark:text-amber-200">
          Ad spend is in dollars and no rate is saved, so it is not counted. Save the dollar rate in <Link className="underline" to="/admin/settings?tab=meta-tracking">Meta Pixel &amp; CAPI settings</Link>.
        </p>
      )}
      <div className="flex flex-wrap items-center justify-between gap-2">
        <p className="max-w-2xl text-xs text-muted-foreground">Ad spend is on the day it was spent; orders are matched to an ad by the ad id in its link. Delivered and returned orders count on their delivery / return day, so an order placed earlier can show under a later ad period.</p>
        <ToggleGroup type="single" value={by} onValueChange={(v) => v && setBy(v as 'campaign' | 'ad')} variant="outline" size="sm">
          <ToggleGroupItem value="campaign" className="h-8 text-xs">By campaign</ToggleGroupItem>
          <ToggleGroupItem value="ad" className="h-8 text-xs">By ad</ToggleGroupItem>
        </ToggleGroup>
      </div>
      {isLoading ? <Skeleton className="h-64 w-full" /> : (
        <div className="overflow-x-auto rounded-lg border">
          <Table>
            <TableHeader><TableRow>
              <TableHead className="sticky left-0 z-10 min-w-[200px] bg-background">{by === 'ad' ? 'Ad' : 'Campaign'}</TableHead>
              {['Ad spend', 'Placed', 'Delivered', 'Returned', 'Revenue', 'Profit before ads', 'Profit after ads', 'ROAS', 'Cost / delivered'].map((h) => <TableHead key={h} className="whitespace-nowrap text-right">{h}</TableHead>)}
            </TableRow></TableHeader>
            <TableBody>
              {groups.length === 0 && <TableRow><TableCell colSpan={10} className="py-8 text-center text-muted-foreground">No ad spend or orders in these dates</TableCell></TableRow>}
              {groups.map((g) => (
                <TableRow key={g.key || 'organic'} className={cn(g.organic && 'text-muted-foreground')}>
                  <TableCell className="sticky left-0 z-10 max-w-[260px] bg-background"><span className="block truncate font-medium" title={g.name}>{g.name}</span>{g.sub && <span className="block truncate text-[11px] text-muted-foreground">{g.sub}</span>}{by === 'campaign' && !g.organic && <span className="text-[11px] text-muted-foreground">{g.ads} ad{g.ads === 1 ? '' : 's'}</span>}</TableCell>
                  <TableCell className="text-right tabular-nums">{g.organic ? '–' : taka(g.spend)}</TableCell>
                  <TableCell className="text-right tabular-nums">{g.placed || '–'}</TableCell>
                  <TableCell className="text-right tabular-nums">{g.delivered || '–'}</TableCell>
                  <TableCell className="text-right tabular-nums">{g.returned || '–'}</TableCell>
                  <TableCell className="text-right tabular-nums">{taka(g.revenue)}</TableCell>
                  <TableCell className="text-right tabular-nums">{money(g.profit_before_ads)}</TableCell>
                  <TableCell className={cn('text-right font-semibold tabular-nums', g.net_after_ads < 0 ? 'text-red-600' : 'text-emerald-600')}>{money(g.net_after_ads)}</TableCell>
                  <TableCell className="text-right tabular-nums">{g.roas ?? '–'}</TableCell>
                  <TableCell className="text-right tabular-nums">{g.cost_per_delivered === null ? '–' : taka(g.cost_per_delivered)}</TableCell>
                </TableRow>
              ))}
              {groups.length > 0 && !search && (
                <TableRow className="border-t-2 bg-muted/40 font-semibold hover:bg-muted/40">
                  <TableCell className="sticky left-0 z-10 bg-muted/40">Total</TableCell>
                  <TableCell className="text-right tabular-nums">{taka(total.spend)}</TableCell><TableCell className="text-right tabular-nums">{total.placed}</TableCell>
                  <TableCell className="text-right tabular-nums">{total.delivered}</TableCell><TableCell className="text-right tabular-nums">{total.returned}</TableCell>
                  <TableCell className="text-right tabular-nums">{taka(total.revenue)}</TableCell><TableCell className="text-right tabular-nums">{money(total.profit_before_ads)}</TableCell>
                  <TableCell className={cn('text-right tabular-nums', total.net_after_ads < 0 ? 'text-red-600' : 'text-emerald-600')}>{money(total.net_after_ads)}</TableCell>
                  <TableCell className="text-right tabular-nums">{total.roas ?? '–'}</TableCell><TableCell className="text-right tabular-nums">{total.cost_per_delivered === null ? '–' : taka(total.cost_per_delivered)}</TableCell>
                </TableRow>
              )}
            </TableBody>
          </Table>
        </div>
      )}
    </div>
  );
}
