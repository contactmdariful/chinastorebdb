import { useState } from 'react';
import { Dialog, DialogContent, DialogFooter, DialogHeader, DialogTitle, DialogDescription } from '@/components/ui/dialog';
import { Button } from '@/components/ui/button';
import { Textarea } from '@/components/ui/textarea';
import { Checkbox } from '@/components/ui/checkbox';
import { Label } from '@/components/ui/label';

interface Props {
  open: boolean;
  booked: boolean;
  pending?: boolean;
  onOpenChange: (open: boolean) => void;
  onConfirm: (reason: string, courierBookingCancelled: boolean) => void;
}

/** Cancellation always records a reason; booked orders need explicit courier-side cancellation. */
export default function CancelOrderDialog({ open, booked, pending, onOpenChange, onConfirm }: Props) {
  const [reason, setReason] = useState('');
  const [courierCancelled, setCourierCancelled] = useState(false);
  const canSubmit = reason.trim().length >= 3 && (!booked || courierCancelled) && !pending;
  return (
    <Dialog open={open} onOpenChange={(o) => { if (!o) { setReason(''); setCourierCancelled(false); } onOpenChange(o); }}>
      <DialogContent>
        <DialogHeader>
          <DialogTitle>Cancel order</DialogTitle>
          <DialogDescription>Stock is not changed by cancelling. The reason and your name are saved in the order history.</DialogDescription>
        </DialogHeader>
        <div className="space-y-3">
          <Label htmlFor="cancel-reason">Reason</Label>
          <Textarea id="cancel-reason" maxLength={500} value={reason} onChange={(e) => setReason(e.target.value)} placeholder="e.g. Customer changed their mind" />
          {booked && (
            <label className="flex items-start gap-2 text-sm">
              <Checkbox checked={courierCancelled} onCheckedChange={(v) => setCourierCancelled(v === true)} />
              <span>I have cancelled this parcel in the courier panel.</span>
            </label>
          )}
        </div>
        <DialogFooter>
          <Button variant="outline" onClick={() => onOpenChange(false)}>Keep order</Button>
          <Button variant="destructive" disabled={!canSubmit} onClick={() => onConfirm(reason.trim(), courierCancelled)}>Cancel order</Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}
