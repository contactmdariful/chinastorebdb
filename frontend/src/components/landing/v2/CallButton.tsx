import { Phone } from 'lucide-react';
import { useSiteInfo } from '@/hooks/useSettings';

/** "কল করুন" beside the order buttons. The number comes from Settings → Site Information; no number, no button. */
export default function CallButton({ compact = false }: { compact?: boolean }) {
  const { data } = useSiteInfo();
  const tel = String(data?.phone ?? '').replace(/[^\d+]/g, '');
  if (tel.length < 6) return null;
  const link = (
    <a href={`tel:${tel}`} data-testid="lp-call" aria-label={`কল করুন ${tel}`}
      className={compact
        ? 'flex h-[52px] w-[58px] shrink-0 flex-col items-center justify-center rounded-2xl border-2 bg-white text-xs font-bold leading-tight no-underline'
        : 'inline-flex min-h-[48px] items-center justify-center gap-2 rounded-full border-2 bg-white px-7 text-lg font-bold no-underline shadow-sm'}
      style={{ borderColor: 'var(--lp-accent, #16a34a)', color: 'var(--lp-accent, #15803d)' }}>
      <Phone className="h-5 w-5" aria-hidden="true" />{compact ? 'কল' : 'কল করুন'}
    </a>
  );
  return compact ? link : <div className="lp-call-wrap" style={{ display: 'flex', justifyContent: 'center', marginTop: 10 }}>{link}</div>;
}
