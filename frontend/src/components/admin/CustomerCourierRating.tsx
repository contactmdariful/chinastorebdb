import { useIsMutating, useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { supabase } from '@/integrations/supabase/client';
import { useAuth } from '@/contexts/AuthContext';
import { Button } from '@/components/ui/button';
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from '@/components/ui/table';
import { RefreshCw } from 'lucide-react';
import { COURIER_CACHE_COLUMNS, courierPhone, refreshAdminCourier, type CourierCacheRow } from '@/lib/adminCourier';
import CourierRatingSummary from './CourierRatingSummary';
import { useAdvancePaymentConfig } from '@/hooks/useSettings';

function courierEntries(value: unknown): Array<[string, { total: number; success: number; cancel: number }]> {
  if (!value || typeof value !== 'object') return [];
  return Object.entries(value).flatMap(([name, stats]) => {
    if (!stats || typeof stats !== 'object') return [];
    const row = stats as Record<string, unknown>;
    if (![row.total, row.success, row.cancel].every(v => typeof v === 'number' && Number.isFinite(v) && v >= 0)) return [];
    return [[name, { total: Number(row.total), success: Number(row.success), cancel: Number(row.cancel) }]];
  });
}

export default function CustomerCourierRating({ phone }: { phone: string }) {
  const { user } = useAuth();
  const client = useQueryClient();
  const normalized = courierPhone(phone);
  const { data: advanceConfig } = useAdvancePaymentConfig();
  const threshold = advanceConfig?.threshold_percentage ?? 60;
  const { data: row, isLoading, error } = useQuery({
    queryKey: ['fraud-cache-rating', user?.id, normalized],
    queryFn: async () => {
      const result = await supabase.from('fraud_check_cache').select(COURIER_CACHE_COLUMNS).eq('phone', normalized).maybeSingle();
      if (result.error) throw result.error;
      return result.data;
    },
    // Reuse the visible-page result immediately, then refresh from the database, not the provider.
    initialData: () => {
      for (const [, rows] of client.getQueriesData<CourierCacheRow[]>({ queryKey: ['fraud-cache-ratings', user?.id] })) {
        const cached = rows?.find(r => courierPhone(r.phone) === normalized);
        if (cached) return cached;
      }
      return undefined;
    },
    initialDataUpdatedAt: 0,
    staleTime: 30_000,
    enabled: !!user && !!normalized,
    retry: false,
  });
  const key = ['admin-courier-refresh', user?.id, normalized];
  const refreshing = useIsMutating({ mutationKey: key }) > 0;
  const refresh = useMutation({
    mutationKey: key,
    mutationFn: async () => {
      if (!user) throw new Error('Sign in to refresh courier history');
      await refreshAdminCourier(normalized, user.id);
    },
    onSuccess: async () => {
      await Promise.all([
        client.invalidateQueries({ queryKey: ['fraud-cache-ratings'] }),
        client.invalidateQueries({ queryKey: ['fraud-cache-rating'] }),
      ]);
    },
  });
  const entries = courierEntries(row?.courier_data);
  return <div className="space-y-3">
    <div className="flex items-start justify-between gap-2">
      <CourierRatingSummary row={row ?? undefined} loading={isLoading || refreshing} error={!!error || refresh.isError} onDetails={() => {}} />
      <Button variant="outline" size="icon" title="Refresh courier history" aria-label="Refresh courier history" disabled={refreshing || !user} onClick={() => refresh.mutate()}>
        <RefreshCw className={`h-4 w-4 ${refreshing ? 'animate-spin' : ''}`} />
      </Button>
    </div>
    {(error || refresh.error) && <p role="alert" className="text-sm text-destructive">Courier history could not be refreshed. {row ? 'The last cached result is retained.' : 'Try again later.'}</p>}
    {row?.cached_at && <p className="text-xs text-muted-foreground">Checked: {new Date(row.cached_at).toLocaleString('en-GB')}</p>}
    {row?.source && <p className="text-xs text-muted-foreground">Source: {row.source === 'courier' ? 'Courier provider' : row.source === 'internal' ? 'Store order history (not courier coverage)' : 'No delivery history'}</p>}
    {entries.length > 0 && <Table><TableHeader><TableRow><TableHead>Courier</TableHead><TableHead>Total</TableHead><TableHead>Delivered</TableHead><TableHead>Failed</TableHead></TableRow></TableHeader>
      <TableBody>{entries.map(([name, stats]) => <TableRow key={name}><TableCell className="capitalize">{name}</TableCell><TableCell>{stats.total}</TableCell><TableCell>{stats.success}</TableCell><TableCell>{stats.cancel}</TableCell></TableRow>)}</TableBody>
    </Table>}
    <p className="text-xs text-muted-foreground">Failed includes provider-reported cancellations or returns. A separate return count is not supplied.</p>
    {advanceConfig?.is_enabled && row?.total_deliveries != null && row.total_deliveries > 0 && row.rating != null && <p className="text-sm">{row.rating < threshold ? 'Below advance-payment threshold' : 'Meets advance-payment threshold'} ({threshold}%).</p>}
  </div>;
}