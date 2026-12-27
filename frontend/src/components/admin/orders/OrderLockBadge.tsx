import { UserCog } from 'lucide-react';
import { useOrderLocks } from '@/hooks/useOrderLock';

/** "Working: name" on an order another staff member has open right now. */
export default function OrderLockBadge({ orderId }: { orderId: string }) {
  const { data } = useOrderLocks();
  const lock = data?.find((l) => l.order_id === orderId && !l.mine);
  if (!lock) return null;
  return (
    <span title={`${lock.user_name} is working on this order`} data-testid="order-lock-badge"
      className="inline-flex max-w-[9rem] items-center gap-1 truncate rounded-full bg-amber-100 px-1.5 py-0.5 text-[11px] font-semibold text-amber-800 dark:bg-amber-950/50 dark:text-amber-200">
      <UserCog className="h-3 w-3 shrink-0" aria-hidden /><span className="truncate">{lock.user_name}</span>
    </span>
  );
}
