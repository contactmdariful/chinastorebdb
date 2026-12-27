import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle } from '@/components/ui/dialog';
import { Button } from '@/components/ui/button';
import { NoteComposer } from './OrderNotesPanel';

interface Props { open: boolean; orderId: string; minChars: number; canSkip: boolean; onDone: () => void; onStay: () => void }

/** Shown when staff leave a Pending order they opened without writing anything: what happened on this order? */
export default function LeaveNoteDialog({ open, orderId, minChars, canSkip, onDone, onStay }: Props) {
  return (
    <Dialog open={open} onOpenChange={(o) => { if (!o) onStay(); }}>
      <DialogContent className="sm:max-w-lg">
        <DialogHeader>
          <DialogTitle>Add a note before you leave</DialogTitle>
          <DialogDescription>This order is still Pending. Write what you did or what the customer said, so the next person can carry on.</DialogDescription>
        </DialogHeader>
        <NoteComposer orderId={orderId} autoFocus minChars={minChars} submitLabel="Save note and leave" onAdded={onDone} />
        <div className="flex justify-between gap-2 pt-1">
          <Button variant="outline" size="sm" onClick={onStay}>Stay on this order</Button>
          {canSkip && <Button variant="ghost" size="sm" onClick={onDone}>I only looked</Button>}
        </div>
      </DialogContent>
    </Dialog>
  );
}
