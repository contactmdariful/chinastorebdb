import { useEffect, useState } from 'react';
import { Loader2, Printer } from 'lucide-react';
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from '@/components/ui/dialog';
import { Button } from '@/components/ui/button';
import { Label } from '@/components/ui/label';
import { RadioGroup, RadioGroupItem } from '@/components/ui/radio-group';
import { useToast } from '@/hooks/use-toast';
import { useSiteInfo } from '@/hooks/useSettings';
import { openPrintWindow } from '@/lib/printWindow';
import { LABEL_SIZES, printShippingLabels, rememberLabelSize, savedLabelSize, type LabelOrder } from '@/lib/shippingLabel';

/** Choose the sticker size and print parcel labels for one or many booked orders. */
export default function LabelPrintDialog({ orders, open, onOpenChange }: { orders: LabelOrder[]; open: boolean; onOpenChange: (v: boolean) => void }) {
  const { toast } = useToast();
  const { data: site } = useSiteInfo();
  const [size, setSize] = useState(savedLabelSize());
  const [busy, setBusy] = useState(false);
  useEffect(() => { if (open) setSize(savedLabelSize()); }, [open]);
  const booked = orders.filter((o) => o.consignment_id);
  const skipped = orders.length - booked.length;

  const print = async () => {
    const w = openPrintWindow('Labels');
    if (!w) { toast({ title: 'Allow pop-ups for this site to print labels', variant: 'destructive' }); return; }
    setBusy(true);
    rememberLabelSize(size);
    try {
      const n = await printShippingLabels(w, booked, size, { name: site?.name_en || 'ChinaStoreBD', phone: site?.phone });
      toast({ title: `${n} label${n === 1 ? '' : 's'} ready to print` });
      onOpenChange(false);
    } catch (e) {
      w.close();
      toast({ title: 'Could not make labels', description: (e as Error).message, variant: 'destructive' });
    } finally {
      setBusy(false);
    }
  };

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="max-w-md">
        <DialogHeader>
          <DialogTitle className="flex items-center gap-2"><Printer className="h-4 w-4" />Print parcel label{booked.length === 1 ? '' : 's'}</DialogTitle>
          <DialogDescription>
            {booked.length} label{booked.length === 1 ? '' : 's'}{skipped > 0 ? ` · ${skipped} not booked with a courier yet (skipped)` : ''}. Pick your sticker size — set the same paper size in the printer dialog.
          </DialogDescription>
        </DialogHeader>
        <RadioGroup value={size} onValueChange={setSize} className="grid grid-cols-1 gap-2 sm:grid-cols-2">
          {LABEL_SIZES.map((s) => (
            <Label key={s.key} htmlFor={`ls-${s.key}`} className="flex cursor-pointer items-center gap-2 rounded-md border p-2.5 text-sm font-normal has-[:checked]:border-primary has-[:checked]:bg-primary/5">
              <RadioGroupItem value={s.key} id={`ls-${s.key}`} />{s.label}
            </Label>
          ))}
        </RadioGroup>
        <DialogFooter>
          <Button variant="outline" onClick={() => onOpenChange(false)}>Cancel</Button>
          <Button onClick={print} disabled={busy || booked.length === 0} className="gap-1.5">
            {busy ? <Loader2 className="h-4 w-4 animate-spin" /> : <Printer className="h-4 w-4" />}Print {booked.length > 1 ? `${booked.length} labels` : 'label'}
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}
