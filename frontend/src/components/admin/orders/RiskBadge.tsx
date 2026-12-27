import { AlertTriangle, ShieldAlert } from 'lucide-react';
import { riskBadgeShown, riskLabel, type OrderRiskInfo } from '@/lib/orderRisk';

/** Small staff-only badge on an order row: hover for the reasons. Nothing is shown for a low-risk order. */
export default function RiskBadge({ risk }: { risk: OrderRiskInfo | undefined }) {
  if (!riskBadgeShown(risk)) return null;
  const red = risk.level === 'red';
  const Icon = red ? ShieldAlert : AlertTriangle;
  return (
    <span data-testid="risk-badge" data-level={risk.level} title={`${risk.reasons.join(' · ')}${risk.advice ? ` — ${risk.advice}` : ''}`}
      className={`inline-flex items-center gap-1 rounded-full px-1.5 py-0.5 text-[11px] font-semibold ${red ? 'bg-red-100 text-red-800' : 'bg-amber-100 text-amber-800'}`}>
      <Icon className="h-3 w-3 shrink-0" aria-hidden />{riskLabel(risk.level)}
    </span>
  );
}
