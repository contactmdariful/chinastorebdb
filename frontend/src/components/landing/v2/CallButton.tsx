import type { ReactNode } from 'react';
import { Phone } from 'lucide-react';
import { useSiteInfo } from '@/hooks/useSettings';
import { useFooterSettings } from '@/hooks/useFooterSettings';

/** The WhatsApp chat link for the number in Admin → Footer settings; '' when there is none. */
export function useWhatsAppHref(): string {
  const { data } = useFooterSettings();
  const number = data?.whatsapp_number?.replace(/\D/g, '') || '';
  return number ? `https://wa.me/${number}?text=${encodeURIComponent(data?.whatsapp_message || 'Hi, I need help!')}` : '';
}

/** Where "কল করুন" leads: WhatsApp (owner's choice), or a phone call while no WhatsApp number is set. */
function useCallHref(): string {
  const whatsapp = useWhatsAppHref();
  const { data } = useSiteInfo();
  const tel = String(data?.phone ?? '').replace(/[^\d+]/g, '');
  return whatsapp || (tel.length < 6 ? '' : `tel:${tel}`);
}

/** "কল করুন". No WhatsApp number and no phone number, no button. */
export default function CallButton({ compact = false }: { compact?: boolean }) {
  const href = useCallHref();
  if (!href) return null;
  return (
    <a href={href} rel="noopener" data-testid="lp-call" aria-label="কল করুন"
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
  return useCallHref() ? <div className="lp-pair">{children}<CallButton /></div> : <>{children}</>;
}
