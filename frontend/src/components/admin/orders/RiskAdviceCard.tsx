import { ShieldAlert, ShieldCheck, AlertTriangle } from 'lucide-react';
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card';
import { useOrderRisk, riskLabel } from '@/lib/orderRisk';

/** Order page: how risky is this cash-on-delivery order, why, and what to do. Staff only. */
export default function RiskAdviceCard({ orderId }: { orderId: string }) {
  const { data } = useOrderRisk([orderId]);
  const r = data?.[orderId];
  if (!r) return null;
  const tone = r.level === 'red' ? 'text-red-700' : r.level === 'yellow' ? 'text-amber-700' : 'text-emerald-700';
  const Icon = r.level === 'red' ? ShieldAlert : r.level === 'yellow' ? AlertTriangle : ShieldCheck;
  return (
    <Card data-testid="risk-advice" data-level={r.level}>
      <CardHeader className="pb-2"><CardTitle className={`flex items-center gap-2 text-base ${tone}`}><Icon className="h-4 w-4" />{riskLabel(r.level)}</CardTitle></CardHeader>
      <CardContent className="space-y-2 text-sm">
        {r.advice && <p className="font-medium">{r.advice}</p>}
        {r.reasons.length > 0 && <ul className="list-disc space-y-0.5 pl-5 text-muted-foreground">{r.reasons.map((x) => <li key={x}>{x}</li>)}</ul>}
        <p className="text-xs text-muted-foreground">Based on this customer&apos;s earlier orders, the saved courier record and recent repeat orders. Only staff can see this.</p>
      </CardContent>
    </Card>
  );
}
