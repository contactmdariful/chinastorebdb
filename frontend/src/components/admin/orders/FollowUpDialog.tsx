import { useEffect, useState } from 'react';
import { Loader2, PhoneCall } from 'lucide-react';
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from '@/components/ui/dialog';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { Textarea } from '@/components/ui/textarea';
import { cn } from '@/lib/utils';
import { addDays, format } from '@/lib/bdDate';
import { setFollowUp } from '@/lib/followUp';

export const FOLLOW_UP_REASONS = [
  { value: 'no_answer', label: 'No answer' },
  { value: 'busy', label: 'Busy' },
  { value: 'switched_off', label: 'Phone off' },
  { value: 'call_back', label: 'Asked to call back' },
  { value: 'other', label: 'Other' },
] as const;

/** Dhaka wall time "yyyy-MM-ddTHH:mm" → Date. */
const fromDhaka = (local: string) => new Date(`${local}:00+06:00`);
const toDhakaInput = (d: Date) => format(d, "yyyy-MM-dd'T'HH:mm");

const WHEN = [
  { key: '1h', label: 'In 1 hour', at: () => new Date(Date.now() + 3600_000) },
  { key: '3h', label: 'In 3 hours', at: () => new Date(Date.now() + 3 * 3600_000) },
  { key: 'evening', label: 'This evening (7 PM)', at: () => fromDhaka(`${format(new Date(), 'yyyy-MM-dd')}T19:00`) },
  { key: 'tomorrow', label: 'Tomorrow 10 AM', at: () => fromDhaka(`${format(addDays(new Date(), 1), 'yyyy-MM-dd')}T10:00`) },
  { key: 'custom', label: 'Pick a time', at: () => null },
] as const;

interface Props {
  order: { id: string; order_number?: string | null; status?: string; customer_name?: string; customer_phone?: string } | null;
  onOpenChange: (open: boolean) => void;
  onSaved: () => void;
}

/** Move a Pending order to Follow-up calls: why, and when to call again. The order stays Pending. */
export default function FollowUpDialog({ order, onOpenChange, onSaved }: Props) {
  const [reason, setReason] = useState<string>('no_answer');
  const [when, setWhen] = useState<string>('3h');
  const [custom, setCustom] = useState('');
  const [note, setNote] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    if (!order) return;
    setReason('no_answer'); setWhen('3h'); setNote(''); setError(null);
    setCustom(toDhakaInput(new Date(Date.now() + 2 * 3600_000)));
  }, [order]);

  const options = WHEN.filter((w) => w.key !== 'evening' || (w.at() as Date).getTime() > Date.now() + 15 * 60_000);
  const at = when === 'custom' ? (custom ? fromDhaka(custom) : null) : WHEN.find((w) => w.key === when)?.at() ?? null;

  const save = async () => {
    if (!order || !at || Number.isNaN(at.getTime())) { setError('Choose when to call again'); return; }
    if (at.getTime() < Date.now()) { setError('That time has already passed'); return; }
    setBusy(true); setError(null);
    try {
      await setFollowUp(order.id, { reason, at, note });
      onSaved();
      onOpenChange(false);
    } catch (e) {
      setError(e instanceof Error ? e.message : 'Could not save');
    } finally {
      setBusy(false);
    }
  };

  return (
    <Dialog open={!!order} onOpenChange={onOpenChange}>
      <DialogContent className="max-w-md">
        <DialogHeader>
          <DialogTitle className="flex items-center gap-2"><PhoneCall className="h-5 w-5 text-primary" />Follow-up call</DialogTitle>
          <DialogDescription>
            {order?.order_number ? `Order #${order.order_number}` : 'Incomplete order'} · {order?.customer_name} {order?.customer_phone ? `· ${order.customer_phone}` : ''}. {order?.status === 'abandoned' ? 'It stays Incomplete and comes back to the top of the list at that time.' : 'It stays Pending and moves to the Follow-up queue.'}
          </DialogDescription>
        </DialogHeader>

        <div className="space-y-4">
          <div className="space-y-2">
            <Label>Why</Label>
            <div className="flex flex-wrap gap-2" role="radiogroup" aria-label="Reason">
              {FOLLOW_UP_REASONS.map((r) => (
                <button key={r.value} type="button" role="radio" aria-checked={reason === r.value} onClick={() => setReason(r.value)}
                  className={cn('rounded-full border px-3 py-1.5 text-sm', reason === r.value ? 'border-primary bg-primary text-primary-foreground' : 'hover:border-primary/50')}>
                  {r.label}
                </button>
              ))}
            </div>
          </div>
          <div className="space-y-2">
            <Label>Call again</Label>
            <div className="flex flex-wrap gap-2" role="radiogroup" aria-label="When">
              {options.map((w) => (
                <button key={w.key} type="button" role="radio" aria-checked={when === w.key} onClick={() => setWhen(w.key)}
                  className={cn('rounded-full border px-3 py-1.5 text-sm', when === w.key ? 'border-primary bg-primary text-primary-foreground' : 'hover:border-primary/50')}>
                  {w.label}
                </button>
              ))}
            </div>
            {when === 'custom' && <Input type="datetime-local" value={custom} onChange={(e) => setCustom(e.target.value)} aria-label="Follow-up time" />}
            {at && !Number.isNaN(at.getTime()) && <p className="text-xs text-muted-foreground">Next call: {format(at, 'EEE dd MMM, h:mm a')}</p>}
          </div>
          <div className="space-y-2">
            <Label htmlFor="fu-note">Note (optional)</Label>
            <Textarea id="fu-note" rows={2} maxLength={300} value={note} onChange={(e) => setNote(e.target.value)} placeholder="e.g. call after 5 PM, asked about size" />
          </div>
          {error && <p className="text-sm text-destructive" role="alert">{error}</p>}
        </div>

        <DialogFooter>
          <Button variant="outline" onClick={() => onOpenChange(false)} disabled={busy}>Cancel</Button>
          <Button onClick={save} disabled={busy} className="gap-2">{busy && <Loader2 className="h-4 w-4 animate-spin" />}Save follow-up</Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}
