import { useState } from 'react';
import { CheckCircle2, Loader2, Send, AlertCircle } from 'lucide-react';
import { usePurchaseStatus } from '@/hooks/usePurchaseStatus';
import { Button } from '@/components/ui/button';
import { Tooltip, TooltipContent, TooltipProvider, TooltipTrigger } from '@/components/ui/tooltip';
import { AlertDialog, AlertDialogContent, AlertDialogHeader, AlertDialogTitle, AlertDialogDescription, AlertDialogFooter, AlertDialogCancel } from '@/components/ui/alert-dialog';
import { useToast } from '@/hooks/use-toast';

const LABEL = { sent: 'Sent', failed: 'Failed', not_sent: 'Not sent', not_eligible: 'Not a purchase yet', earlier_order: 'Not resent (earlier order)' } as const;

export default function PurchaseStatus({ orderId, status, createdAt }: { orderId: string; status: string; createdAt?: string; version?: string }) {
  const { data, isLoading, isError, send, canEdit } = usePurchaseStatus(orderId, status, createdAt);
  const [confirm, setConfirm] = useState(false);
  const [details, setDetails] = useState(false);
  const canResendDetails = canEdit && !isError && data?.state === 'sent' && data.missingCustomerDetails === true;
  const { toast } = useToast();
  const canSend = canEdit && !isError && (data?.state === 'not_sent' || data?.state === 'failed');
  const tip = isError ? 'Purchase status could not be checked. The order is unchanged.'
    : data?.state === 'sent' ? `Meta accepted this Purchase${data.sentAt ? ` on ${new Date(data.sentAt).toLocaleString('en-GB')}` : ''}. It is only sent once.`
    : data?.state === 'failed' ? `Last try failed: ${data.error}`
    : data?.state === 'earlier_order' ? 'Orders placed before 22 Nov are not resent.'
    : data?.state === 'not_eligible' ? 'Only Confirmed, Shipped or Delivered orders count as a Purchase.'
    : 'This Purchase has not reached Meta yet.';
  return <div className="flex flex-wrap items-center gap-1 text-[11px] text-muted-foreground" aria-live="polite">
    <TooltipProvider><Tooltip><TooltipTrigger asChild>
      <span tabIndex={0} className={`inline-flex items-center gap-1 ${data?.state === 'failed' ? 'text-destructive' : ''}`}>
        {isLoading || send.isPending ? <Loader2 className="h-3 w-3 animate-spin" /> : data?.state === 'sent' ? <CheckCircle2 className="h-3 w-3 text-primary" /> : <AlertCircle className="h-3 w-3" />}
        Purchase: {isLoading ? 'Checking' : send.isPending ? 'Sending…' : isError || !data ? 'Unavailable' : LABEL[data.state]}
      </span>
    </TooltipTrigger><TooltipContent className="max-w-72">{tip}</TooltipContent></Tooltip></TooltipProvider>
    {canSend && <Button variant="outline" size="sm" className="h-6 px-2 text-[11px]" disabled={send.isPending} onClick={() => setConfirm(true)}>
      <Send className="mr-1 h-3 w-3" />{data?.state === 'failed' ? 'Resend' : 'Send'}
    </Button>}
    {canResendDetails && <Button variant="outline" size="sm" className="h-6 px-2 text-[11px]" disabled={send.isPending} onClick={() => setDetails(true)}>
      <Send className="mr-1 h-3 w-3" />Resend with customer details
    </Button>}
    <AlertDialog open={details} onOpenChange={open => { if (!send.isPending) setDetails(open); }}>
      <AlertDialogContent><AlertDialogHeader><AlertDialogTitle>Resend Purchase with customer details?</AlertDialogTitle>
        <AlertDialogDescription>The first Purchase reached Meta without the customer's phone, so Meta could not match it. This sends it once more with phone, name and email (encoded), under a new ID. It can be done only once per order, and Events Manager will show two Purchases for this order.</AlertDialogDescription></AlertDialogHeader>
        <AlertDialogFooter><AlertDialogCancel disabled={send.isPending}>Go back</AlertDialogCancel><Button disabled={send.isPending} onClick={async () => {
          try {
            const r = await send.mutateAsync(true); setDetails(false);
            toast({ title: r.alreadySent ? 'Already resent with customer details' : 'Purchase resent with customer details', description: r.testMode ? 'Test Event Code is set, so it went to Test Events only.' : undefined });
          } catch (e) { toast({ title: 'Purchase not resent', description: e instanceof Error ? e.message : 'Try again.', variant: 'destructive' }); }
        }}>{send.isPending && <Loader2 className="mr-2 h-4 w-4 animate-spin" />}Resend</Button></AlertDialogFooter>
      </AlertDialogContent>
    </AlertDialog>
    <AlertDialog open={confirm} onOpenChange={open => { if (!send.isPending) setConfirm(open); }}>
      <AlertDialogContent><AlertDialogHeader><AlertDialogTitle>Send Purchase to Meta?</AlertDialogTitle>
        <AlertDialogDescription>Sends this order's one Purchase with its order value. Meta counts it only once, even if pressed again.</AlertDialogDescription></AlertDialogHeader>
        <AlertDialogFooter><AlertDialogCancel disabled={send.isPending}>Go back</AlertDialogCancel><Button disabled={send.isPending} onClick={async () => {
          try {
            const r = await send.mutateAsync(false); setConfirm(false);
            toast({ title: r.alreadySent ? 'Purchase was already sent' : 'Purchase sent to Meta', description: r.testMode ? 'Test Event Code is set, so it went to Test Events only.' : undefined });
          } catch (e) { toast({ title: 'Purchase not sent', description: e instanceof Error ? e.message : 'Try again.', variant: 'destructive' }); }
        }}>{send.isPending && <Loader2 className="mr-2 h-4 w-4 animate-spin" />}Send Purchase</Button></AlertDialogFooter>
      </AlertDialogContent>
    </AlertDialog>
  </div>;
}
