import { useState } from 'react';
import { Pin, PinOff, Loader2, StickyNote } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { Textarea } from '@/components/ui/textarea';
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card';
import { Badge } from '@/components/ui/badge';
import { useToast } from '@/hooks/use-toast';
import { format } from '@/lib/bdDate';
import { NOTE_KINDS, QUICK_NOTES, type NoteKind, type OrderNote } from '@/lib/orderTeam';
import { useAddOrderNote, useOrderNotes, usePinOrderNote } from '@/hooks/useOrderTeam';

const kindLabel = (k: string) => NOTE_KINDS.find((x) => x.value === k)?.label ?? 'Note';
const when = (iso: string) => format(new Date(iso.includes('T') ? iso : `${iso.replace(' ', 'T')}Z`), 'dd MMM, h:mm a');

/** Pinned notes of an order: always shown at the top of the order page so nobody misses them. */
export function PinnedNotes({ orderId }: { orderId: string }) {
  const { data } = useOrderNotes(orderId);
  const pinned = (data ?? []).filter((n) => n.pinned);
  if (!pinned.length) return null;
  return (
    <div role="note" data-testid="pinned-notes" className="space-y-1 rounded-lg border border-amber-300 bg-amber-50 p-3 text-sm text-amber-950 dark:border-amber-800 dark:bg-amber-950/30 dark:text-amber-100">
      {pinned.map((n) => (
        <p key={n.id} className="flex items-start gap-2"><Pin className="mt-0.5 h-3.5 w-3.5 shrink-0" aria-hidden /><span className="min-w-0 break-words [overflow-wrap:anywhere]"><b>{n.user_name}:</b> {n.body}</span></p>
      ))}
    </div>
  );
}

interface ComposerProps { orderId: string; autoFocus?: boolean; minChars?: number; onAdded?: () => void; submitLabel?: string }

/** Write a note: pick a quick note or type, choose what kind it is, optionally pin it. */
export function NoteComposer({ orderId, autoFocus, minChars = 1, onAdded, submitLabel = 'Add note' }: ComposerProps) {
  const [body, setBody] = useState('');
  const [kind, setKind] = useState<NoteKind>('call');
  const [pinned, setPinned] = useState(false);
  const add = useAddOrderNote(orderId);
  const { toast } = useToast();
  const enough = body.replace(/[\s.\-_,!?]/g, '').length >= Math.max(1, minChars);
  const submit = () => {
    if (!enough || add.isPending) return;
    add.mutate({ body: body.trim(), kind, pinned }, {
      onSuccess: () => { setBody(''); setPinned(false); onAdded?.(); },
      onError: (e) => toast({ title: 'Note not saved', description: (e as Error).message, variant: 'destructive' }),
    });
  };
  return (
    <div className="space-y-2">
      <div className="flex flex-wrap gap-1.5" aria-label="Quick notes">
        {QUICK_NOTES.map((q) => (
          <button key={q.text} type="button" onClick={() => { setKind(q.kind); setBody((b) => (b.trim() ? `${b.trim()}. ${q.text}` : q.text)); }}
            className="rounded-full border px-2.5 py-1 text-xs hover:bg-muted">{q.text}</button>
        ))}
      </div>
      <Textarea aria-label="Note" autoFocus={autoFocus} rows={2} maxLength={1000} value={body} onChange={(e) => setBody(e.target.value)} placeholder="What happened? Who said what?" />
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div className="flex flex-wrap items-center gap-2">
          <div role="radiogroup" aria-label="Note kind" className="inline-flex overflow-hidden rounded-md border text-xs">
            {NOTE_KINDS.map((k) => (
              <button key={k.value} type="button" role="radio" aria-checked={kind === k.value} onClick={() => setKind(k.value)}
                className={`px-2.5 py-1.5 ${kind === k.value ? 'bg-primary text-primary-foreground' : 'hover:bg-muted'}`}>{k.label}</button>
            ))}
          </div>
          <label className="flex items-center gap-1.5 text-xs"><input type="checkbox" checked={pinned} onChange={(e) => setPinned(e.target.checked)} />Pin to top</label>
        </div>
        <Button size="sm" onClick={submit} disabled={!enough || add.isPending}>{add.isPending && <Loader2 className="mr-1.5 h-4 w-4 animate-spin" />}{submitLabel}</Button>
      </div>
      {minChars > 1 && body && !enough && <p className="text-xs text-muted-foreground">Write a little more ({minChars}+ characters).</p>}
    </div>
  );
}

function NoteRow({ n, orderId }: { n: OrderNote; orderId: string }) {
  const pin = usePinOrderNote(orderId);
  return (
    <li className="rounded-md border p-2.5 text-sm">
      <div className="flex flex-wrap items-center justify-between gap-2 text-xs text-muted-foreground">
        <span className="flex flex-wrap items-center gap-1.5"><b className="text-foreground">{n.user_name}</b><Badge variant="outline" className="h-5 px-1.5 text-[10px]">{kindLabel(n.kind)}</Badge>{when(n.created_at)}</span>
        <button type="button" aria-label={n.pinned ? 'Unpin note' : 'Pin note'} title={n.pinned ? 'Unpin' : 'Pin to top'} disabled={pin.isPending}
          onClick={() => pin.mutate({ id: n.id, pinned: !n.pinned })} className="rounded p-1 hover:bg-muted">
          {n.pinned ? <PinOff className="h-3.5 w-3.5" /> : <Pin className="h-3.5 w-3.5" />}
        </button>
      </div>
      <p className="mt-1 whitespace-pre-wrap break-words [overflow-wrap:anywhere]">{n.body}</p>
    </li>
  );
}

/** The order's note log (who wrote what and when) with a writing box and quick notes. */
export default function OrderNotesPanel({ orderId, minChars }: { orderId: string; minChars?: number }) {
  const { data, isLoading, error } = useOrderNotes(orderId);
  const notes = [...(data ?? [])].sort((a, b) => Number(b.pinned) - Number(a.pinned));
  return (
    <Card data-testid="order-notes">
      <CardHeader className="pb-3"><CardTitle className="flex items-center gap-2 text-lg"><StickyNote className="h-4 w-4" />Order notes</CardTitle></CardHeader>
      <CardContent className="space-y-3">
        <NoteComposer orderId={orderId} minChars={minChars} />
        {isLoading ? <Loader2 className="h-4 w-4 animate-spin text-muted-foreground" />
          : error ? <p className="text-sm text-red-600">Could not load the notes.</p>
          : notes.length === 0 ? <p className="text-sm text-muted-foreground">No notes yet. Write what you did on this order, so the next person knows.</p>
          : <ul className="space-y-2">{notes.map((n) => <NoteRow key={n.id} n={n} orderId={orderId} />)}</ul>}
      </CardContent>
    </Card>
  );
}
