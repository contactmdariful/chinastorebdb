import { useState } from 'react';
import { Button } from '@/components/ui/button';
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from '@/components/ui/dialog';
import { cn } from '@/lib/utils';

/** Why an order is cancelled: recorded with the cancellation so reports can show what loses orders. */
export const CANCEL_REASONS = [
  { value: 'no_answer', label: 'ফোন ধরেনি / বন্ধ' },
  { value: 'fake', label: 'ভুয়া / ভুল নম্বর' },
  { value: 'changed_mind', label: 'নিতে চায় না / মত পাল্টেছে' },
  { value: 'price', label: 'দাম বা ডেলিভারি চার্জ বেশি মনে হয়েছে' },
  { value: 'duplicate', label: 'একই অর্ডার দুবার' },
  { value: 'out_of_stock', label: 'স্টক নেই' },
  { value: 'delivery_time', label: 'ডেলিভারিতে দেরি' },
  { value: 'other', label: 'অন্য কারণ' },
] as const;
export type CancelReason = (typeof CANCEL_REASONS)[number]['value'];
export const cancelReasonLabel = (v: string | null | undefined) => CANCEL_REASONS.find((r) => r.value === v)?.label ?? null;

interface Props {
  open: boolean;
  busy?: boolean;
  onCancel: (reason: CancelReason) => void;
  onClose: () => void;
}

export default function CancelReasonDialog({ open, busy, onCancel, onClose }: Props) {
  const [reason, setReason] = useState<CancelReason | null>(null);
  return (
    <Dialog open={open} onOpenChange={(o) => { if (!o) { setReason(null); onClose(); } }}>
      <DialogContent className="sm:max-w-md">
        <DialogHeader>
          <DialogTitle>Cancel order</DialogTitle>
          <DialogDescription className="font-bangla">কেন বাতিল হচ্ছে? (রিপোর্টে দেখাবে)</DialogDescription>
        </DialogHeader>
        <div role="radiogroup" aria-label="Cancel reason" className="grid gap-2 font-bangla">
          {CANCEL_REASONS.map((r) => (
            <button key={r.value} type="button" role="radio" aria-checked={reason === r.value} onClick={() => setReason(r.value)}
              className={cn('rounded-lg border px-3 py-2.5 text-left text-sm', reason === r.value ? 'border-destructive bg-destructive/5 font-semibold' : 'border-border')}>
              {r.label}
            </button>
          ))}
        </div>
        <DialogFooter>
          <Button variant="outline" onClick={() => { setReason(null); onClose(); }}>Keep order</Button>
          <Button variant="destructive" disabled={!reason || busy} onClick={() => reason && onCancel(reason)}>Cancel order</Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}
