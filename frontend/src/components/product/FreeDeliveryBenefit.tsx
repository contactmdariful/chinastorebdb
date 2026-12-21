import { Truck } from 'lucide-react';
import { cn } from '@/lib/utils';

export default function FreeDeliveryBenefit({ compact = false }: { compact?: boolean }) {
  return (
    <div className={cn(
      'flex min-w-0 items-center gap-3 rounded-lg border border-primary/25 bg-primary/5 font-bangla',
      compact ? 'px-3 py-2' : 'px-4 py-3',
    )}>
      <div className={cn('flex shrink-0 items-center justify-center rounded-full bg-primary text-primary-foreground', compact ? 'h-8 w-8' : 'h-11 w-11')}>
        <Truck className={compact ? 'h-4 w-4' : 'h-5 w-5'} aria-hidden="true" />
      </div>
      <div className="min-w-0">
        <p className={cn('font-bold leading-snug text-primary', compact ? 'text-base' : 'text-lg')}>🎉 ফ্রি ডেলিভারি!</p>
        <p className={cn('leading-snug text-muted-foreground', compact ? 'text-xs' : 'text-sm')}>
          ঢাকার ভিতরে ও বাইরে — সারা বাংলাদেশে{compact ? ' কোনো ডেলিভারি চার্জ নেই' : <><br />কোনো ডেলিভারি চার্জ নেই</>}
        </p>
      </div>
    </div>
  );
}