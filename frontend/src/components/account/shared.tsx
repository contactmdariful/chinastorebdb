import { type ReactNode } from 'react';
import { Link } from 'react-router-dom';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { Check, Truck, Home, Loader2, Package } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { cn } from '@/lib/utils';
import { format } from '@/lib/bdDate';
import { portal, journey, STATUS_LABEL, STATUS_TONE, type PortalOrder } from '@/lib/customerPortal';

/** One cached portal call; every account page reads through this so data is shared between pages. */
export function usePortal<T>(action: string, body: Record<string, unknown> = {}, enabled = true) {
  return useQuery({ queryKey: ['portal', action, body], queryFn: () => portal<T>(action, body), enabled, staleTime: 30_000 });
}
export function useRefreshPortal() {
  const qc = useQueryClient();
  return () => qc.invalidateQueries({ queryKey: ['portal'] });
}

export const when = (iso: string | null | undefined, pattern = 'dd MMM yyyy, hh:mm a') => (iso ? format(new Date(iso), pattern) : '');

export const StatusBadge = ({ status, className }: { status: string; className?: string }) => (
  <span className={cn('inline-flex items-center gap-1.5 whitespace-nowrap rounded-full border px-3 py-1 text-xs font-semibold', STATUS_TONE[status] ?? 'bg-muted text-foreground', className)}>
    {status === 'shipped' && <Truck className="h-3.5 w-3.5" />}
    {status === 'delivered' && <Check className="h-3.5 w-3.5" />}
    {STATUS_LABEL[status] ?? status}
  </span>
);

export const PageTitle = ({ title, hint, action }: { title: string; hint?: string; action?: ReactNode }) => (
  <div className="mb-5 flex flex-wrap items-end justify-between gap-3">
    <div>
      <h1 className="text-2xl font-bold tracking-tight text-foreground">{title}</h1>
      {hint && <p className="mt-1 text-sm text-muted-foreground">{hint}</p>}
    </div>
    {action}
  </div>
);

export const Panel = ({ children, className }: { children: ReactNode; className?: string }) => (
  <div className={cn('rounded-2xl border border-border/70 bg-card p-4 shadow-sm sm:p-5', className)}>{children}</div>
);

export const Loading = () => (
  <div className="flex justify-center py-16"><Loader2 className="h-7 w-7 animate-spin text-muted-foreground" /></div>
);

export const Empty = ({ icon, title, text, cta }: { icon?: ReactNode; title: string; text?: string; cta?: { to: string; label: string } }) => (
  <div className="rounded-2xl border border-dashed border-border bg-card/50 px-6 py-14 text-center">
    <div className="mx-auto mb-3 flex h-12 w-12 items-center justify-center rounded-full bg-primary/10 text-primary">{icon ?? <Package className="h-6 w-6" />}</div>
    <p className="font-semibold text-foreground">{title}</p>
    {text && <p className="mx-auto mt-1 max-w-sm text-sm text-muted-foreground">{text}</p>}
    {cta && <Button asChild className="mt-4 rounded-full"><Link to={cta.to}>{cta.label}</Link></Button>}
  </div>
);

export const Thumb = ({ src, alt, className }: { src?: string | null; alt: string; className?: string }) => (
  <div className={cn('flex shrink-0 items-center justify-center overflow-hidden rounded-xl bg-muted', className)}>
    {src ? <img src={src} alt={alt} loading="lazy" decoding="async" className="h-full w-full object-cover" /> : <Package className="h-6 w-6 text-muted-foreground" />}
  </div>
);

/** Placed → Confirmed → In Transit → Delivered, with the time each step happened. */
export const OrderStepper = ({ order, compact }: { order: PortalOrder; compact?: boolean }) => {
  const j = journey(order);
  return (
    <div>
      <ol className="grid grid-cols-4 gap-1">
        {j.steps.map((s, i) => {
          const done = i < j.reached || (i === j.reached && (order.status === 'delivered' || order.status === 'partial_delivered' || order.status === 'returned'));
          const current = i === j.reached && !done && !j.ended;
          const Icon = i === 0 ? Package : i === 2 ? Truck : i === 3 ? Home : Check;
          return (
            <li key={s.key} className="relative flex flex-col items-center text-center">
              {i > 0 && <span className={cn('absolute right-1/2 top-4 h-0.5 w-full -translate-y-1/2', i <= j.reached ? 'bg-green-500' : 'bg-border')} aria-hidden />}
              <span className={cn('relative z-10 flex h-8 w-8 items-center justify-center rounded-full border-2 bg-background',
                done ? 'border-green-500 bg-green-500 text-white' : current ? 'border-primary bg-primary text-primary-foreground' : 'border-border text-muted-foreground')}>
                {done ? <Check className="h-4 w-4" /> : <Icon className="h-4 w-4" />}
              </span>
              <span className={cn('mt-1.5 text-[11px] font-semibold leading-tight sm:text-xs', current ? 'text-primary' : done ? 'text-foreground' : 'text-muted-foreground')}>{s.label}</span>
              {!compact && <span className="mt-0.5 text-[10px] leading-tight text-muted-foreground sm:text-[11px]">{s.at ? when(s.at, 'dd MMM, hh:mm a') : i === 3 ? 'Expected soon' : '—'}</span>}
            </li>
          );
        })}
      </ol>
      {j.ended && <p className="mt-3 text-center text-sm font-medium text-destructive">This order was {j.ended.toLowerCase()}.</p>}
    </div>
  );
};
