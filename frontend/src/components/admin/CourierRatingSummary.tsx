import { Loader2 } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { courierCacheState, type CourierCacheRow } from '@/lib/adminCourier';

export default function CourierRatingSummary({ row, loading, error, onDetails }: { row?: CourierCacheRow; loading?: boolean; error?: boolean; onDetails: () => void }) {
  const state = courierCacheState(row);
  const hasHistory = row?.total_deliveries != null && row.total_deliveries > 0;
  return <div className="space-y-0.5 mt-1">
    <Button variant="outline" size="sm" onClick={onDetails} className="h-auto min-h-8 max-w-full justify-start gap-1.5 px-2 py-1 text-xs whitespace-normal text-left">
      {loading && <Loader2 className="h-3 w-3 shrink-0 animate-spin" />}
      {hasHistory && row.rating != null ? `${row.rating}% success` : row && !hasHistory ? 'No delivery history' : loading ? 'Loading rating…' : error ? 'Rating error' : 'Rating unavailable'}
      {row && <span className="text-muted-foreground">· {state === 'stale' ? 'Stale cache' : 'Cached'}{row.source === 'internal' ? ' · Store history' : ''}</span>}
    </Button>
    {hasHistory && <p className="text-xs text-muted-foreground break-words">{row.total_deliveries} total · {row.successful_deliveries ?? '—'} delivered · {row.failed_deliveries ?? '—'} failed</p>}
  </div>;
}