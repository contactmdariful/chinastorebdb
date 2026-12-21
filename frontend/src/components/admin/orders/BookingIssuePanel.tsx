import { useState } from 'react';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { AlertTriangle } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { useToast } from '@/hooks/use-toast';
import { resolveCourierBooking } from '@/lib/lifecycleActions';
import { lifecycleTable } from '@/lib/lifecycleActions';

interface Attempt { id: string; provider: string; state: string; error_summary: string | null; http_status: number | null; started_at: string }

/** Reconcile an unclear booking after checking the courier panel. Never invents consignment IDs. */
export default function BookingIssuePanel({ orderId }: { orderId: string }) {
  const { toast } = useToast();
  const queryClient = useQueryClient();
  const [consignment, setConsignment] = useState('');
  const { data: attempt } = useQuery({
    queryKey: ['booking-attempt', orderId],
    queryFn: async () => {
      const { data, error } = await lifecycleTable('courier_booking_attempts')
        .select('id, provider, state, error_summary, http_status, started_at').eq('order_id', orderId).order('started_at', { ascending: false }).limit(1).maybeSingle();
      if (error) throw error;
      return data as unknown as Attempt | null;
    },
  });
  const resolve = useMutation({
    mutationFn: (r: 'booked' | 'not_booked') => resolveCourierBooking(attempt!.id, r, consignment.trim() || undefined),
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ['admin-orders'] });
      queryClient.invalidateQueries({ queryKey: ['booking-attempt', orderId] });
      toast({ title: 'Booking resolved' });
    },
    onError: (e: Error) => toast({ title: 'Not resolved', description: e.message, variant: 'destructive' }),
  });
  if (!attempt || !['uncertain', 'failed', 'in_flight'].includes(attempt.state)) return null;
  return (
    <div className="space-y-2 rounded-lg border border-destructive/40 p-4">
      <p className="font-medium flex items-center gap-2"><AlertTriangle className="h-4 w-4 text-destructive" />
        {attempt.state === 'failed' ? 'Courier rejected the booking' : 'Courier booking result unclear'} ({attempt.provider})
      </p>
      {attempt.error_summary && <p className="text-sm text-muted-foreground">{attempt.error_summary}</p>}
      {attempt.state === 'failed' ? (
        <p className="text-sm">Fix the order details and book again.</p>
      ) : (
        <>
          <p className="text-sm">Check the {attempt.provider} panel for this order, then record what you found.</p>
          <div className="flex flex-wrap gap-2">
            <Input className="max-w-xs" value={consignment} onChange={(e) => setConsignment(e.target.value)} placeholder="Consignment ID from courier panel" />
            <Button size="sm" disabled={!consignment.trim() || resolve.isPending} onClick={() => resolve.mutate('booked')}>It was booked</Button>
            <Button size="sm" variant="outline" disabled={resolve.isPending} onClick={() => resolve.mutate('not_booked')}>Not booked</Button>
          </div>
        </>
      )}
    </div>
  );
}
