import type { ReactNode } from 'react';
import { Phone } from 'lucide-react';
import { useSiteInfo } from '@/hooks/useSettings';

function useStoreTel(): string {
  const { data } = useSiteInfo();
  const tel = String(data?.phone ?? '').replace(/[^\d+]/g, '');
  return tel.length < 6 ? '' : tel;
}

/** "কল করুন". The number comes from Settings → Site Information; no number, no button. */
export default function CallButton({ compact = false }: { compact?: boolean }) {
  const tel = useStoreTel();
  if (!tel) return null;
  return (
    <a href={`tel:${tel}`} data-testid="lp-call" aria-label={`কল করুন ${tel}`}
      className={compact
        ? 'flex h-[52px] w-[58px] shrink-0 flex-col items-center justify-center rounded-2xl border-2 text-xs font-bold leading-tight no-underline'
        : 'lp-call no-underline'}
      style={{ background: 'var(--lp-surface, #fff)', borderColor: 'var(--lp-accent, #16a34a)', color: 'var(--lp-accent, #15803d)' }}>
      <Phone className="h-5 w-5 shrink-0" aria-hidden="true" />{compact ? 'কল' : 'কল করুন'}
    </a>
  );
}

/** An order button and the call button side by side, same size and border. Without a number the order button stands alone. */
export function CtaPair({ children }: { children: ReactNode }) {
  return useStoreTel() ? <div className="lp-pair">{children}<CallButton /></div> : <>{children}</>;
}
