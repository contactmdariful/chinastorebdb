import { useEffect, useState } from 'react';
import { Calculator, Loader2, Pencil } from 'lucide-react';
import { toast } from 'sonner';
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { Badge } from '@/components/ui/badge';
import { cn } from '@/lib/utils';
import { usePermissions } from '@/hooks/usePermissions';
import { taka, useOrderFinance, useSetCourierCharge } from '@/hooks/useFinance';

const SOURCE_LABEL: Record<string, string> = { webhook: 'from Steadfast', payment: 'from Steadfast payout', statement: 'from payment file', manual: 'typed by staff' };
const SHOWN_FOR = ['confirmed', 'shipped', 'delivered', 'partial_delivered', 'returned'];

/** Order page: what this order earns (or loses) after cost, packaging, courier charge and COD fee. Accounting staff only. */
export default function OrderFinancePanel({ orderId, status }: { orderId: string; status: string }) {
  const { hasPermission, userRoles } = usePermissions();
  const allowed = hasPermission('accounting.view') || userRoles.includes('admin');
  const visible = allowed && SHOWN_FOR.includes(status);
  const { data: f, isLoading } = useOrderFinance(orderId, visible);
  const setCharge = useSetCourierCharge();
  const [editing, setEditing] = useState(false);
  const [charge, setChargeText] = useState('');
  useEffect(() => { if (f?.courier_charge != null) setChargeText(String(f.courier_charge)); }, [f?.courier_charge]);

  if (!visible) return null;
  const save = () => {
    const n = Number(charge);
    if (!Number.isFinite(n) || n < 0 || n > 5000) { toast.error('Enter the courier charge (0–5000)'); return; }
    setCharge.mutate({ orderId, courierCharge: n }, {
      onSuccess: () => { toast.success('Courier charge saved'); setEditing(false); },
      onError: (e: Error) => toast.error(e.message || 'Could not save'),
    });
  };

  const settled = f && (f.kind === 'earned' || f.kind === 'returned');
  const rows: [string, number | null, string?][] = f ? [
    ['Product sale', f.sales],
    ['Delivery paid by customer', f.customer_shipping],
    ['Product cost', f.goods_cost ? -f.goods_cost : 0],
    ['Packaging & other', f.extra_cost ? -f.extra_cost : 0],
    ['Courier charge', f.courier_charge == null ? null : -f.courier_charge, f.courier_charge_known ? SOURCE_LABEL[f.courier_charge_source ?? ''] : 'estimate'],
    ['COD fee', f.cod_charge ? -f.cod_charge : 0],
  ] : [];

  return (
    <Card>
      <CardHeader className="pb-3">
        <CardTitle className="flex items-center gap-2 text-lg"><Calculator className="h-4 w-4" />Profit</CardTitle>
      </CardHeader>
      <CardContent className="space-y-3 text-sm">
        {isLoading || !f ? <Loader2 className="h-4 w-4 animate-spin" /> : (
          <>
            {!settled && <p className="text-xs text-muted-foreground">Expected — counted in accounts when the parcel is delivered.</p>}
            {f.missing_cost && <Badge variant="destructive">Product cost missing — add it in the product</Badge>}
            <dl className="divide-y">
              {rows.filter(([label, v]) => v !== 0 || label === 'Courier charge').map(([label, v, note]) => (
                <div key={label} className="flex items-center justify-between gap-3 py-1.5">
                  <dt>{label}{note && <span className={cn('ml-1.5 text-xs', note === 'estimate' ? 'text-amber-600' : 'text-muted-foreground')}>({note})</span>}</dt>
                  <dd className="tabular-nums">{v == null ? '—' : `${v < 0 ? '−' : ''}${taka(Math.abs(v))}`}</dd>
                </div>
              ))}
              <div className="flex items-center justify-between gap-3 py-2 font-semibold">
                <dt>{f.kind === 'returned' ? 'Loss on return' : f.expected ? 'Expected profit' : 'Profit'}</dt>
                <dd className={cn('tabular-nums', (f.profit ?? 0) < 0 ? 'text-red-600' : 'text-emerald-600')}>
                  {f.profit == null ? '—' : `${f.profit < 0 ? '−' : ''}${taka(Math.abs(f.profit))}`}
                </dd>
              </div>
            </dl>
            {f.delivery_gap != null && f.delivery_gap > 0 && (
              <p className="text-xs text-muted-foreground">Courier took {taka(f.delivery_gap)} more than the customer paid for delivery.</p>
            )}
            {editing ? (
              <div className="flex flex-wrap items-end gap-2">
                <div className="space-y-1">
                  <Label htmlFor="courier-charge">Courier charge (৳)</Label>
                  <Input id="courier-charge" inputMode="decimal" className="h-9 w-32" value={charge} onChange={(e) => setChargeText(e.target.value)} />
                </div>
                <Button size="sm" onClick={save} disabled={setCharge.isPending}>{setCharge.isPending && <Loader2 className="mr-1 h-3.5 w-3.5 animate-spin" />}Save</Button>
                <Button size="sm" variant="ghost" onClick={() => setEditing(false)}>Cancel</Button>
              </div>
            ) : (
              <Button size="sm" variant="outline" className="gap-1.5" onClick={() => setEditing(true)}><Pencil className="h-3.5 w-3.5" />Set courier charge</Button>
            )}
          </>
        )}
      </CardContent>
    </Card>
  );
}
