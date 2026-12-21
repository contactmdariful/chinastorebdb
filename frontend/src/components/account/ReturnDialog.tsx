import { useState } from 'react';
import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle } from '@/components/ui/dialog';
import { Button } from '@/components/ui/button';
import { Textarea } from '@/components/ui/textarea';
import { Checkbox } from '@/components/ui/checkbox';
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@/components/ui/select';
import { Loader2 } from 'lucide-react';
import { toast } from 'sonner';
import { portal, type PortalOrder } from '@/lib/customerPortal';
import { useRefreshPortal } from './shared';

export const REASON_LABEL: Record<string, string> = {
  damaged: 'Item arrived damaged', wrong_item: 'Wrong item received', not_as_described: 'Not as described',
  size_issue: 'Size or fit issue', changed_mind: 'Changed my mind', other: 'Something else',
};

/** Asks for a return on a delivered order: which items, why, and what went wrong. Staff review it in the admin. */
export default function ReturnDialog({ order, onClose }: { order: PortalOrder; onClose: () => void }) {
  const [pick, setPick] = useState<Record<string, number>>({});
  const [reason, setReason] = useState('');
  const [details, setDetails] = useState('');
  const [busy, setBusy] = useState(false);
  const refresh = useRefreshPortal();

  const send = async () => {
    const items = Object.entries(pick).filter(([, q]) => q > 0).map(([order_item_id, quantity]) => ({ order_item_id, quantity }));
    if (items.length === 0) return toast.error('Choose the items you want to return');
    if (!reason) return toast.error('Please choose a reason');
    setBusy(true);
    try {
      await portal('request-return', { order_id: order.id, reason, details, items });
      toast.success('Return request sent. We will contact you soon.');
      refresh();
      onClose();
    } catch (e) { toast.error((e as Error).message); } finally { setBusy(false); }
  };

  return (
    <Dialog open onOpenChange={(o) => !o && onClose()}>
      <DialogContent className="max-h-[90vh] overflow-y-auto sm:max-w-lg">
        <DialogHeader>
          <DialogTitle>Return / refund · Order #{order.order_number}</DialogTitle>
          <DialogDescription>Tell us what to take back. Our team reviews every request and calls you.</DialogDescription>
        </DialogHeader>
        <div className="space-y-4">
          <div className="space-y-2">
            {order.items.map((i) => (
              <label key={i.id} className="flex cursor-pointer items-center gap-3 rounded-xl border p-2.5">
                <Checkbox checked={(pick[i.id] ?? 0) > 0} onCheckedChange={(c) => setPick((p) => ({ ...p, [i.id]: c ? i.quantity : 0 }))} />
                <span className="min-w-0 flex-1 truncate text-sm font-medium">{i.product_name}</span>
                {(pick[i.id] ?? 0) > 0 && i.quantity > 1 && (
                  <select value={pick[i.id]} onChange={(e) => setPick((p) => ({ ...p, [i.id]: Number(e.target.value) }))} className="rounded-md border bg-background px-2 py-1 text-sm" onClick={(e) => e.stopPropagation()}>
                    {Array.from({ length: i.quantity }, (_, n) => n + 1).map((n) => <option key={n} value={n}>{n} of {i.quantity}</option>)}
                  </select>
                )}
              </label>
            ))}
          </div>
          <Select value={reason} onValueChange={setReason}>
            <SelectTrigger><SelectValue placeholder="Why are you returning?" /></SelectTrigger>
            <SelectContent>{Object.entries(REASON_LABEL).map(([k, v]) => <SelectItem key={k} value={k}>{v}</SelectItem>)}</SelectContent>
          </Select>
          <Textarea value={details} onChange={(e) => setDetails(e.target.value)} placeholder="Describe the problem (optional)" maxLength={1000} className="min-h-[90px]" />
          <Button className="w-full rounded-full" onClick={send} disabled={busy}>{busy && <Loader2 className="mr-2 h-4 w-4 animate-spin" />}Send request</Button>
        </div>
      </DialogContent>
    </Dialog>
  );
}
