import { AlertDialog, AlertDialogAction, AlertDialogCancel, AlertDialogContent, AlertDialogDescription, AlertDialogFooter, AlertDialogHeader, AlertDialogTitle } from '@/components/ui/alert-dialog';

/** "Are you sure?" before a bulk change that is hard to undo. */
export default function ConfirmDialog({ open, title, description, confirmLabel, danger, onConfirm, onOpenChange }: {
  open: boolean; title: string; description: string; confirmLabel: string; danger?: boolean; onConfirm: () => void; onOpenChange: (o: boolean) => void;
}) {
  return (
    <AlertDialog open={open} onOpenChange={onOpenChange}>
      <AlertDialogContent>
        <AlertDialogHeader><AlertDialogTitle>{title}</AlertDialogTitle><AlertDialogDescription>{description}</AlertDialogDescription></AlertDialogHeader>
        <AlertDialogFooter>
          <AlertDialogCancel>Cancel</AlertDialogCancel>
          <AlertDialogAction onClick={onConfirm} className={danger ? 'bg-destructive text-destructive-foreground hover:bg-destructive/90' : undefined}>{confirmLabel}</AlertDialogAction>
        </AlertDialogFooter>
      </AlertDialogContent>
    </AlertDialog>
  );
}
