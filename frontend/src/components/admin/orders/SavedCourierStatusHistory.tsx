import { useInfiniteQuery } from '@tanstack/react-query';
import { supabase } from '@/integrations/supabase/client';
import { Button } from '@/components/ui/button';
import { Badge } from '@/components/ui/badge';
import { format } from '@/lib/bdDate';
import { courierEventTime } from '@/lib/courierTrackingDisplay';
import { RefreshCw } from 'lucide-react';

const PAGE_SIZE = 50;
interface Cursor { created_at: string; id: string }

/** Read existing audit rows, never trigger provider sync or staged writes. */
export default function SavedCourierStatusHistory({ orderId, userId }: { orderId: string; userId: string | undefined }) {
  const history = useInfiniteQuery({
    queryKey: ['admin-courier-status-history', userId, orderId],
    enabled: Boolean(userId && orderId),
    initialPageParam: null as Cursor | null,
    staleTime: 30_000,
    queryFn: async ({ pageParam }) => {
      let query = supabase.from('courier_status_events')
        .select('id,raw_status,source,result,previous_status,resulting_status,created_at')
        .eq('order_id', orderId).order('created_at', { ascending: false }).order('id', { ascending: false }).limit(PAGE_SIZE);
      if (pageParam) query = query.or(`created_at.lt.${pageParam.created_at},and(created_at.eq.${pageParam.created_at},id.lt.${pageParam.id})`);
      const { data, error } = await query;
      if (error) throw new Error('Saved courier updates could not be loaded');
      return data ?? [];
    },
    getNextPageParam: (page) => {
      const last = page[page.length - 1];
      return page.length === PAGE_SIZE && last ? { created_at: last.created_at, id: last.id } : undefined;
    },
  });
  const rows = history.data?.pages.flat() ?? [];
  return <section className="border-t pt-3 space-y-3" aria-label="Saved courier updates">
    <div className="flex items-center justify-between gap-2">
      <h3 className="text-sm font-medium">Saved courier updates</h3>
      <Button variant="ghost" size="icon" aria-label="Refresh saved courier updates" disabled={history.isFetching} onClick={() => history.refetch()}><RefreshCw className="h-4 w-4" /></Button>
    </div>
    {history.isLoading ? <p className="text-sm text-muted-foreground">Loading updates…</p> : null}
    {history.isError ? <div role="alert" className="text-sm text-destructive">Saved courier updates could not be loaded.<Button variant="outline" size="sm" onClick={() => history.refetch()}>Retry</Button></div> : null}
    {!history.isLoading && !history.isError && !rows.length ? <p className="text-sm text-muted-foreground">No saved courier updates.</p> : null}
    <ol className="space-y-3 max-h-80 overflow-y-auto">
      {rows.map(row => <li key={row.id} className="border-l-2 border-border pl-3 space-y-1 text-sm break-words">
        <div className="flex flex-wrap items-center gap-2"><span className="font-medium">{row.raw_status.replace(/_/g, ' ')}</span><Badge variant="outline">{row.result}</Badge></div>
        {row.previous_status !== row.resulting_status && <p>{row.previous_status} → {row.resulting_status}</p>}
        <p className="text-xs text-muted-foreground">Saved: {courierEventTime(row.created_at) ? format(new Date(row.created_at), 'MMM d, yyyy HH:mm:ss') : 'Not available'} · {row.source}</p>
      </li>)}
    </ol>
    {history.hasNextPage && <Button variant="outline" size="sm" disabled={history.isFetchingNextPage} onClick={() => history.fetchNextPage()}>Older courier updates</Button>}
  </section>;
}