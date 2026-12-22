import { useState } from 'react';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { format } from '@/lib/bdDate';
import { PhoneCall } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { Textarea } from '@/components/ui/textarea';
import { Input } from '@/components/ui/input';
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@/components/ui/select';
import { AlertDialog, AlertDialogAction, AlertDialogCancel, AlertDialogContent, AlertDialogDescription, AlertDialogFooter, AlertDialogHeader, AlertDialogTitle } from '@/components/ui/alert-dialog';
import { useToast } from '@/hooks/use-toast';
import { useSendOrderNotification } from '@/hooks/useSmsNotification';
import { CALL_OUTCOMES, lifecycleLabel, outcomeCancels, type LifecycleOrder } from '@/lib/orderStage';
import { recordCallOutcome, startCall } from '@/lib/lifecycleActions';
import { lifecycleTable } from '@/lib/lifecycleActions';

interface CallAttempt { id: string; outcome: string; note: string | null; created_at: string; next_follow_up_at: string | null }

/** Pending-order calling workflow: start call, record outcome, see call history. */
export default function CallWorkflowPanel({ order }: { order: LifecycleOrder & { id: string; call_attempt_count?: number | null } }) {
  const { toast } = useToast();
  const queryClient = useQueryClient();
  const sendNotification = useSendOrderNotification();
  const [outcome, setOutcome] = useState<string>('');
  const [note, setNote] = useState('');
  const [cancelReason, setCancelReason] = useState('');
  const [confirmOpen, setConfirmOpen] = useState(false);

  const { data: attempts } = useQuery({
    queryKey: ['order-call-attempts', order.id],
    queryFn: async () => {
      const { data, error } = await lifecycleTable('order_call_attempts')
        .select('id, outcome, note, created_at, next_follow_up_at').eq('order_id', order.id).order('created_at', { ascending: false }).limit(20);
      if (error) throw error;
      return (data ?? []) as unknown as CallAttempt[];
    },
  });

  const refresh = () => {
    queryClient.invalidateQueries({ queryKey: ['admin-orders'] });
    queryClient.invalidateQueries({ queryKey: ['order-call-attempts', order.id] });
  };
  const start = useMutation({ mutationFn: () => startCall(order.id), onSuccess: refresh, onError: (e: Error) => toast({ title: 'Could not start call', description: e.message, variant: 'destructive' }) });
  const record = useMutation({
    mutationFn: () => recordCallOutcome(order.id, outcome, note, outcomeCancels(outcome) ? cancelReason : undefined),
    onSuccess: (r) => {
      refresh();
      setOutcome(''); setNote(''); setCancelReason(''); setConfirmOpen(false);
      toast({ title: r.status === 'pending' ? 'Call recorded — follow-up scheduled' : `Order ${r.status}` });
      // Same customer messages as the existing status change (confirmed / cancelled only).
      if (r.status === 'confirmed' || r.status === 'cancelled') sendNotification.mutate({ order_id: order.id, new_status: r.status });
    },
    onError: (e: Error) => { setConfirmOpen(false); toast({ title: 'Call not saved', description: e.message, variant: 'destructive' }); },
  });

  const final = outcome === 'confirmed' || outcomeCancels(outcome);
  const canSave = !!outcome && (!outcomeCancels(outcome) || cancelReason.trim().length >= 3) && !record.isPending;

  return (
    <div className="space-y-3 rounded-lg border p-4">
      <div className="flex items-center justify-between gap-2 flex-wrap">
        <h3 className="font-medium flex items-center gap-2"><PhoneCall className="h-4 w-4" />Customer call · {lifecycleLabel(order)}</h3>
        <Button size="sm" variant="outline" onClick={() => start.mutate()} disabled={start.isPending || order.call_status === 'calling'}>Start call</Button>
      </div>
      <div className="grid grid-cols-1 gap-2 sm:grid-cols-2">
        <Select value={outcome} onValueChange={setOutcome}>
          <SelectTrigger aria-label="Call outcome"><SelectValue placeholder="Call outcome" /></SelectTrigger>
          <SelectContent>{CALL_OUTCOMES.map((o) => <SelectItem key={o.value} value={o.value}>{o.label}</SelectItem>)}</SelectContent>
        </Select>
        {outcomeCancels(outcome) && <Input value={cancelReason} maxLength={500} onChange={(e) => setCancelReason(e.target.value)} placeholder="Cancellation reason" />}
      </div>
      <Textarea value={note} maxLength={1000} onChange={(e) => setNote(e.target.value)} placeholder="Call note (optional)" />
      <Button size="sm" disabled={!canSave} onClick={() => (final ? setConfirmOpen(true) : record.mutate())}>Save call</Button>
      {!!attempts?.length && (
        <ul className="space-y-1 text-sm text-muted-foreground">
          {attempts.map((a) => (
            <li key={a.id}>
              {format(new Date(a.created_at), 'dd MMM, h:mm a')} — {CALL_OUTCOMES.find((o) => o.value === a.outcome)?.label ?? a.outcome}
              {a.note ? ` · ${a.note}` : ''}
              {a.next_follow_up_at ? ` · next call ${format(new Date(a.next_follow_up_at), 'dd MMM, h:mm a')}` : ''}
            </li>
          ))}
        </ul>
      )}
      <AlertDialog open={confirmOpen} onOpenChange={setConfirmOpen}>
        <AlertDialogContent>
          <AlertDialogHeader>
            <AlertDialogTitle>{outcome === 'confirmed' ? 'Confirm this order?' : 'Cancel this order?'}</AlertDialogTitle>
            <AlertDialogDescription>
              {outcome === 'confirmed' ? 'The order moves to Confirmed and becomes ready for courier booking.' : 'The order is cancelled with your reason. Stock is not changed.'}
            </AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter>
            <AlertDialogCancel>Back</AlertDialogCancel>
            <AlertDialogAction onClick={(e) => { e.preventDefault(); record.mutate(); }}>Yes, save</AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>
    </div>
  );
}
