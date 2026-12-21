import { useQuery } from '@tanstack/react-query';
import { supabase } from '@/integrations/supabase/client';
import { Button } from '@/components/ui/button';
import { RefreshCw } from 'lucide-react';

/** Read-only list of tracking messages Steadfast pushed to us (rider/hub notes as written by the courier). */
export default function CourierTrackingMessages({ orderId, userId }: { orderId: string; userId: string | undefined }) {
  const q = useQuery({
    queryKey: ['admin-courier-tracking-messages', userId, orderId],
    enabled: Boolean(userId && orderId),
    staleTime: 30_000,
    queryFn: async () => {
      const { data, error } = await (supabase as any).from('courier_tracking_messages')
        .select('id,message,provider_time,received_at').eq('order_id', orderId)
        .order('received_at', { ascending: false }).limit(100);
      if (error) throw new Error('load failed');
      return (data ?? []) as { id: string; message: string; provider_time: string | null; received_at: string }[];
    },
  });
  return <section className="border-t pt-3 space-y-2" aria-label="Courier tracking messages">
    <div className="flex items-center justify-between gap-2">
      <h3 className="text-sm font-medium">Courier tracking messages</h3>
      <Button variant="ghost" size="icon" aria-label="Refresh tracking messages" disabled={q.isFetching} onClick={() => q.refetch()}><RefreshCw className="h-4 w-4" /></Button>
    </div>
    {q.isLoading ? <p className="text-sm text-muted-foreground">Loading…</p> : null}
    {q.isError ? <div role="alert" className="text-sm text-destructive">Tracking messages could not be loaded. <Button variant="outline" size="sm" onClick={() => q.refetch()}>Retry</Button></div> : null}
    {q.data && q.data.length === 0 ? <p className="text-sm text-muted-foreground">No tracking messages received from the courier yet.</p> : null}
    <ul className="space-y-2">
      {q.data?.map((m) => <li key={m.id} className="rounded-md border p-2 text-sm">
        <p className="whitespace-pre-wrap break-words">{m.message}</p>
        <p className="text-xs text-muted-foreground mt-1">{m.provider_time || new Date(m.received_at).toLocaleString('en-GB', { timeZone: 'Asia/Dhaka' })}</p>
      </li>)}
    </ul>
  </section>;
}
