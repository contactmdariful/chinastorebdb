import { Link } from 'react-router-dom';
import { Truck, RotateCcw, ShieldCheck, Banknote } from 'lucide-react';

/**
 * TrustSignals — real, verifiable trust info only.
 * No fake stats, ratings, review counts, urgency, or "N sold today".
 * Each row links to the actual policy page so the claim is auditable.
 */
type Variant = 'compact' | 'full';

interface Item {
  icon: typeof Truck;
  label: string;
  sub?: string;
  to?: string;
}

const items: Item[] = [
  {
    icon: Banknote,
    label: 'Cash on Delivery',
    sub: 'Pay when you receive',
  },
  {
    icon: Truck,
    label: 'Nationwide Delivery',
    sub: 'Dhaka 2–3 / outside 3–5 business days',
    to: '/page/shipping-policy',
  },
  {
    icon: RotateCcw,
    label: 'Easy Returns',
    sub: 'See return policy',
    to: '/page/return-policy',
  },
  {
    icon: ShieldCheck,
    label: 'Secure Checkout',
    sub: 'Encrypted payments',
  },
];

const TrustSignals = ({ variant = 'compact' }: { variant?: Variant }) => {
  const gridClass =
    variant === 'compact'
      ? 'grid grid-cols-2 gap-2'
      : 'grid grid-cols-2 sm:grid-cols-4 gap-3';

  return (
    <div
      className={gridClass}
      role="list"
      aria-label="Purchase trust and delivery information"
    >
      {items.map((it) => {
        const Icon = it.icon;
        const inner = (
          <div className="flex items-center gap-2.5 rounded-xl border border-border/60 bg-card px-3 py-2.5 h-full">
            <div className="flex items-center justify-center h-8 w-8 rounded-full bg-primary/10 shrink-0">
              <Icon className="h-4 w-4 text-primary" strokeWidth={2} />
            </div>
            <div className="min-w-0">
              <div className="text-xs font-semibold text-foreground leading-tight">
                {it.label}
              </div>
              {it.sub && (
                <div className="text-xs text-muted-foreground leading-snug mt-0.5">
                  {it.sub}
                </div>
              )}
            </div>
          </div>
        );

        return (
          <div key={it.label} role="listitem">
            {it.to ? (
              <Link to={it.to} className="block hover:opacity-90 transition-opacity">
                {inner}
              </Link>
            ) : (
              inner
            )}
          </div>
        );
      })}
    </div>
  );
};

export default TrustSignals;
