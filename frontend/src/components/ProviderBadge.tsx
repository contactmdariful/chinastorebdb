import { cn } from '@/lib/utils';

/** Brand colours per provider. Used when no logo image was set for the provider in Settings → Payment Gateways. */
export const PROVIDER_STYLE: Record<string, { name: string; bg: string; fg: string }> = {
  uddoktapay: { name: 'UddoktaPay', bg: '#5b3df5', fg: '#ffffff' },
  sslcommerz: { name: 'SSLCOMMERZ', bg: '#0b5ed7', fg: '#ffffff' },
  paystation: { name: 'PayStation', bg: '#ef4444', fg: '#ffffff' },
  eps: { name: 'EPS', bg: '#0f766e', fg: '#ffffff' },
};

/** Logos supplied by the store owner (public/payment-logos). Providers without a file fall back to a name tile. */
const DEFAULT_LOGO: Record<string, string> = {
  uddoktapay: '/payment-logos/uddoktapay.png',
  sslcommerz: '/payment-logos/sslcommerz.png',
  paystation: '/payment-logos/paystation.png',
  eps: '/payment-logos/eps.png',
};

/** The provider's logo image when set, else its name on a brand-coloured tile. */
export default function ProviderBadge({ id, label, logoUrl, className }: { id: string; label?: string; logoUrl?: string | null; className?: string }) {
  const style = PROVIDER_STYLE[id];
  const name = label || style?.name || id;
  logoUrl = logoUrl || DEFAULT_LOGO[id] || null;
  if (logoUrl) return <img src={logoUrl} alt={name} loading="lazy" className={cn('h-8 w-auto max-w-[110px] rounded object-contain', className)} />;
  return (
    <span className={cn('inline-flex h-8 min-w-[64px] items-center justify-center rounded px-2.5 text-xs font-bold tracking-wide', className)}
      style={{ background: style?.bg ?? '#334155', color: style?.fg ?? '#fff' }}>{name}</span>
  );
}
