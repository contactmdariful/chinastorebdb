import { useState } from 'react';
import { Button } from '@/components/ui/button';
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from '@/components/ui/dialog';
import { Textarea } from '@/components/ui/textarea';
import { cn } from '@/lib/utils';

/** Why an order is cancelled: recorded with the cancellation so the Cancel reasons report can show what loses orders. */
export const CANCEL_REASONS = [
  { value: 'price', label: 'Price or delivery charge felt too high' },
  { value: 'mistake', label: 'Ordered by mistake' },
  { value: 'trust', label: 'Does not trust it yet / wants to see the product first' },
  { value: 'cheaper_elsewhere', label: 'Found it cheaper elsewhere' },
  { value: 'changed_mind', label: 'Changed their mind / does not want it' },
  { value: 'no_answer', label: 'Did not pick up / phone off' },
  { value: 'fake', label: 'Fake order / wrong number' },
  { value: 'duplicate', label: 'Same order placed twice' },
  { value: 'out_of_stock', label: 'Out of stock' },
  { value: 'delivery_time', label: 'Delivery would take too long' },
  { value: 'other', label: 'Other reason' },
] as const;
export type CancelReason = (typeof CANCEL_REASONS)[number]['value'];
export const cancelReasonLabel = (v: string | null | undefined) => CANCEL_REASONS.find((r) => r.value === v)?.label ?? null;

interface Props {
  open: boolean;
  busy?: boolean;
  onCancel: (reason: CancelReason, note: string) => void;
  onClose: () => void;
  /** Staff must write a few words about what the customer said (set in Settings → Order team). */
  noteMinChars?: number;
}

export default function CancelReasonDialog({ open, busy, onCancel, onClose, noteMinChars = 0 }: Props) {
  const [reason, setReason] = useState<CancelReason | null>(null);
  const [note, setNote] = useState('');
  const reset = () => { setReason(null); setNote(''); };
  const noteOk = noteMinChars <= 0 || note.replace(/[\s.\-_,!?]/g, '').length >= noteMinChars;
  return (
    <Dialog open={open} onOpenChange={(o) => { if (!o) { reset(); onClose(); } }}>
      <DialogContent className="sm:max-w-md">
        <DialogHeader>
          <DialogTitle>Cancel order</DialogTitle>
          <DialogDescription>Why is it being cancelled? It is saved with the order and counted in Reports → Cancel reasons.</DialogDescription>
        </DialogHeader>
        <div role="radiogroup" aria-label="Cancel reason" className="grid max-h-[50vh] gap-2 overflow-y-auto">
          {CANCEL_REASONS.map((r) => (
            <button key={r.value} type="button" role="radio" aria-checked={reason === r.value} onClick={() => setReason(r.value)}
              className={cn('rounded-lg border px-3 py-2.5 text-left text-sm', reason === r.value ? 'border-destructive bg-destructive/5 font-semibold' : 'border-border')}>
              {r.label}
            </button>
          ))}
        </div>
        <Textarea aria-label="Cancel note" maxLength={500} rows={2} value={note} onChange={(e) => setNote(e.target.value)}
          placeholder={noteMinChars > 0 ? `Required: what the customer said (${noteMinChars}+ characters)` : 'Optional: what the customer said, in a few words'} />
        <DialogFooter>
          <Button variant="outline" onClick={() => { reset(); onClose(); }}>Keep order</Button>
          <Button variant="destructive" disabled={!reason || !noteOk || busy} onClick={() => { if (reason) { const n = note.trim(); reset(); onCancel(reason, n); } }}>Cancel order</Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}
