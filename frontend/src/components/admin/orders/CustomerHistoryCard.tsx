import { useQuery } from '@tanstack/react-query';
import { Link } from 'react-router-dom';
import { Repeat } from 'lucide-react';
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card';
import { Badge } from '@/components/ui/badge';
import { lookupCustomer } from '@/lib/customerLookup';
import { format } from '@/lib/bdDate';
import { orderPath } from '@/lib/adminPaths';

const utc = (t: string) => new Date(/[zZ]|[+-]\d\d:?\d\d$/.test(t) ? t : t.replace(' ', 'T') + 'Z');

/** The customer's other orders (from their phone number): is this a returning customer, and how did it go? */
export default function CustomerHistoryCard({ phone, orderId }: { phone: string; orderId: string }) {
  const { data } = useQuery({ queryKey: ['customer-lookup', phone, orderId], queryFn: () => lookupCustomer(phone, orderId), staleTime: 60_000 });
  if (!data) return null;
  const c = data.counts;
  return (
    <Card data-testid="customer-history">
      <CardHeader className="pb-2"><CardTitle className="flex items-center gap-2 text-base"><Repeat className="h-4 w-4" />Customer history</CardTitle></CardHeader>
      <CardContent className="space-y-2 text-sm">
        {c.orders === 0 ? <p className="text-muted-foreground font-bangla">নতুন কাস্টমার — আগে কোনো অর্ডার নেই।</p> : (
          <>
            <p className="font-medium font-bangla">পুরাতন কাস্টমার: আরও {c.orders}টি অর্ডার · ডেলিভারি {c.delivered} · বাতিল/ফেরত {c.failed}</p>
            <ul className="divide-y rounded-md border">
              {data.recent.map((o) => (
                <li key={o.id} className="flex items-center justify-between gap-2 px-3 py-1.5">
                  <Link to={orderPath(o)} className="font-medium hover:underline">#{o.order_number ?? '—'}</Link>
                  <span className="text-xs text-muted-foreground">{format(utc(o.created_at), 'dd MMM yyyy')}</span>
                  <Badge variant="outline" className="capitalize">{o.status.replace('_', ' ')}</Badge>
                  <span>৳{Number(o.total).toLocaleString('en-US')}</span>
                </li>
              ))}
            </ul>
          </>
        )}
        {data.blocked && <p className="text-destructive font-bangla">ব্লকড কাস্টমার{data.block_reason ? `: ${data.block_reason}` : ''}</p>}
      </CardContent>
    </Card>
  );
}
