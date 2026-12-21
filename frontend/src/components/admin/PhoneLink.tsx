import { Phone } from 'lucide-react';
import { toLocalPhone } from '@/lib/adminPhone';
import { cn } from '@/lib/utils';

/**
 * A customer's number that dials on tap: the number and a call button are one link (tel:), so on a phone it opens the dialer
 * with the number filled in. The text shown is the number as stored. A click never opens the order behind it.
 */
export default function PhoneLink({ phone, className, showIcon = true }: { phone: string | null | undefined; className?: string; showIcon?: boolean }) {
  if (!phone) return null;
  const dial = (toLocalPhone(phone) || phone).replace(/[^\d+]/g, '');
  return (
    <a href={`tel:${dial}`} onClick={(e) => e.stopPropagation()} aria-label={`Call ${phone}`}
      className={cn('inline-flex items-center gap-1.5 font-semibold text-foreground underline-offset-2 hover:underline active:opacity-70', className)}>
      <span>{phone}</span>
      {showIcon && <span className="flex h-6 w-6 shrink-0 items-center justify-center rounded-full bg-emerald-500 text-white"><Phone className="h-3.5 w-3.5" /></span>}
    </a>
  );
}
