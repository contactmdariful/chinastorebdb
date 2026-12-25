import { Repeat } from 'lucide-react';
import { earlierOrders, type CustomerCounts } from '@/lib/customerLookup';

/** "Returning customer · N orders (X delivered, Y cancelled/returned)" next to a customer in the order list. */
export default function ReturningCustomerBadge({ counts, status }: { counts?: CustomerCounts; status: string }) {
  const n = earlierOrders(counts, status);
  if (!counts || n < 1) return null;
  const delivered = Math.max(0, counts.delivered - (status === 'delivered' ? 1 : 0));
  const failed = Math.max(0, counts.failed - (status === 'cancelled' || status === 'returned' ? 1 : 0));
  return (
    <span
      className="inline-flex items-center gap-1 rounded-full bg-violet-100 px-2 py-0.5 text-[11px] font-medium text-violet-800 dark:bg-violet-900/40 dark:text-violet-200 font-bangla"
      title={`এই কাস্টমারের আরও ${n}টি অর্ডার আছে: ডেলিভারি ${delivered}, বাতিল/ফেরত ${failed}`}
      data-testid="returning-customer"
    >
      <Repeat className="h-3 w-3" aria-hidden="true" />পুরাতন কাস্টমার · {n} অর্ডার{delivered ? ` · ✓${delivered}` : ''}{failed ? ` · ✗${failed}` : ''}
    </span>
  );
}
