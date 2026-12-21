import { Link } from 'react-router-dom';
import { Wallet } from 'lucide-react';
import { Empty, Loading, PageTitle, Panel, usePortal, when } from '@/components/account/shared';
import { taka } from '@/lib/customerPortal';
import { cn } from '@/lib/utils';

interface Row { order_id: string; order_number: string; date: string; method: string; total: number; paid: number; due: number; status: string; order_status: string; transaction_id: string | null }
const TONE: Record<string, [string, string]> = {
  paid: ['Paid', 'bg-green-50 text-green-700 border-green-200'], partial: ['Partly paid', 'bg-orange-50 text-orange-700 border-orange-200'],
  due: ['Pay on delivery', 'bg-amber-50 text-amber-800 border-amber-200'], refund_review: ['Under review', 'bg-blue-50 text-blue-700 border-blue-200'], closed: ['Closed', 'bg-gray-100 text-gray-700 border-gray-200'],
};
const method = (m: string) => (m === 'cod' ? 'Cash on Delivery' : m.charAt(0).toUpperCase() + m.slice(1));

export default function Payments() {
  const { data, isLoading } = usePortal<{ payments: Row[]; paid_total: number; due_total: number }>('payments');
  if (isLoading) return <Loading />;
  const rows = data?.payments ?? [];
  return (
    <div>
      <PageTitle title="Payments" hint="What you paid and what is still to pay on delivery" />
      <div className="mb-4 grid grid-cols-2 gap-3">
        <Panel><p className="text-xs text-muted-foreground">Total paid</p><p className="text-2xl font-extrabold text-green-600">{taka(data?.paid_total)}</p></Panel>
        <Panel><p className="text-xs text-muted-foreground">To pay on delivery</p><p className="text-2xl font-extrabold text-primary">{taka(data?.due_total)}</p></Panel>
      </div>
      {rows.length === 0 ? <Empty icon={<Wallet className="h-6 w-6" />} title="No payments yet" /> : (
        <div className="space-y-2.5">
          {rows.map((r) => {
            const [label, tone] = TONE[r.status] ?? TONE.closed;
            return (
              <Panel key={r.order_id} className="flex flex-wrap items-center justify-between gap-3">
                <div className="min-w-0">
                  <Link to={`/account/orders/${r.order_id}`} className="font-bold hover:text-primary">Order #{r.order_number}</Link>
                  <p className="text-xs text-muted-foreground">{when(r.date)} · {method(r.method)}{r.transaction_id ? ` · ${r.transaction_id}` : ''}</p>
                </div>
                <div className="text-right">
                  <p className="font-bold">{taka(r.total)}</p>
                  <p className="text-xs text-muted-foreground">Paid {taka(r.paid)}{r.due > 0 ? ` · Due ${taka(r.due)}` : ''}</p>
                </div>
                <span className={cn('rounded-full border px-3 py-1 text-xs font-semibold', tone)}>{label}</span>
              </Panel>
            );
          })}
        </div>
      )}
    </div>
  );
}
