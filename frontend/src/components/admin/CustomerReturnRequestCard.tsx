import { useState } from 'react';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { supabase } from '@/integrations/supabase/client';
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card';
import { Button } from '@/components/ui/button';
import { Textarea } from '@/components/ui/textarea';
import { useToast } from '@/hooks/use-toast';
import { RotateCcw } from 'lucide-react';

// return_requests is newer than the generated client types.
// eslint-disable-next-line @typescript-eslint/no-explicit-any
const db = supabase as any;

type Req = { id: string; reason: string; details: string | null; items: { order_item_id: string; quantity: number }[] | null; status: string; staff_note: string | null; created_at: string };
const NEXT: Record<string, { to: string; label: string; variant?: 'default' | 'outline' | 'destructive' }[]> = {
  requested: [{ to: 'approved', label: 'Approve' }, { to: 'rejected', label: 'Reject', variant: 'destructive' }],
  approved: [{ to: 'received', label: 'Mark received' }, { to: 'rejected', label: 'Reject', variant: 'destructive' }],
  received: [{ to: 'refunded', label: 'Mark refunded' }],
};

/** A customer's own return request from their account. Staff decide here; stock is restocked through Return Received as usual. */
const CustomerReturnRequestCard = ({ orderId, items }: { orderId: string; items: { id: string; product_name: string }[] }) => {
  const qc = useQueryClient();
  const { toast } = useToast();
  const [note, setNote] = useState('');
  const { data } = useQuery({
    queryKey: ['return-requests', orderId],
    queryFn: async () => (await db.rpc('staff_order_return_requests', { _order_id: orderId })).data as Req[] | null,
  });
  if (!data?.length) return null;
  const move = async (r: Req, to: string) => {
    const { error } = await db.rpc('staff_set_return_request', { _id: r.id, _status: to, _note: note });
    if (error) return toast({ title: 'Could not update', description: error.message, variant: 'destructive' });
    setNote('');
    qc.invalidateQueries({ queryKey: ['return-requests', orderId] });
    toast({ title: `Return ${to}` });
  };
  return (
    <Card>
      <CardHeader className="pb-2"><CardTitle className="flex items-center gap-2 text-base"><RotateCcw className="h-4 w-4" />Customer return request</CardTitle></CardHeader>
      <CardContent className="space-y-4">
        {data.map((r) => (
          <div key={r.id} className="space-y-2 rounded-lg border p-3 text-sm">
            <div className="flex items-center justify-between"><b className="capitalize">{r.reason.replace(/_/g, ' ')}</b><span className="rounded-full border px-2.5 py-0.5 text-xs font-semibold capitalize">{r.status}</span></div>
            {r.details && <p>{r.details}</p>}
            <ul className="list-disc pl-5 text-muted-foreground">{(r.items ?? []).map((i) => <li key={i.order_item_id}>{items.find((x) => x.id === i.order_item_id)?.product_name ?? 'Item'} × {i.quantity}</li>)}</ul>
            {NEXT[r.status] && (
              <>
                <Textarea value={note} onChange={(e) => setNote(e.target.value)} placeholder="Message shown to the customer (optional)" className="min-h-[60px]" />
                <div className="flex flex-wrap gap-2">{NEXT[r.status].map((n) => <Button key={n.to} size="sm" variant={n.variant ?? 'default'} onClick={() => move(r, n.to)}>{n.label}</Button>)}</div>
              </>
            )}
            {r.staff_note && <p className="rounded bg-muted p-2">{r.staff_note}</p>}
          </div>
        ))}
        <p className="text-xs text-muted-foreground">Once the parcel is back, use Return Received so stock and profit stay right.</p>
      </CardContent>
    </Card>
  );
};
export default CustomerReturnRequestCard;
