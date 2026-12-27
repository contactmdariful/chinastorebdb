import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle } from '@/components/ui/dialog';
import { Button } from '@/components/ui/button';
import { NoteComposer } from './OrderNotesPanel';

interface Props { open: boolean; orderId: string; title: string; minChars: number; onDone: () => void; onClose: () => void }

/** Moving an order backwards (undo delivery, back to New) needs a note saying why, saved in the order's note log. */
export default function StatusNoteDialog({ open, orderId, title, minChars, onDone, onClose }: Props) {
  return (
    <Dialog open={open} onOpenChange={(o) => { if (!o) onClose(); }}>
      <DialogContent className="sm:max-w-lg">
        <DialogHeader>
          <DialogTitle>{title}</DialogTitle>
          <DialogDescription>Write why. The note is saved on the order for everyone on the team.</DialogDescription>
        </DialogHeader>
        <NoteComposer orderId={orderId} autoFocus minChars={minChars} submitLabel="Save note and continue" onAdded={onDone} />
        <div className="flex justify-start pt-1"><Button variant="outline" size="sm" onClick={onClose}>Cancel</Button></div>
      </DialogContent>
    </Dialog>
  );
}
