import { Clock, UserCheck, Loader2 } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@/components/ui/select';
import { useToast } from '@/hooks/use-toast';
import { useAuth } from '@/contexts/AuthContext';
import { useAssignOrders, useIsOrderBoss, useOrderTeamSettings, useTeamMembers } from '@/hooks/useOrderTeam';
import { slaState, waitingLabel } from '@/lib/orderTeam';

/** The call timer of an order, as a small chip (nothing for orders that are not timed). */
export function SlaChip({ order, className = '' }: { order: { status: string; created_at: string; first_contact_at?: string | null }; className?: string }) {
  const settings = useOrderTeamSettings();
  const s = slaState(order, settings);
  if (!s) return null;
  const look = s.state === 'alert' ? 'bg-red-600 text-white' : s.state === 'due' ? 'bg-red-100 text-red-700' : 'bg-zinc-100 text-zinc-700';
  const text = s.state === 'ok' ? `Waiting ${waitingLabel(s.minutes)}` : `Not called · ${waitingLabel(s.minutes)}`;
  return (
    <span data-testid="sla-chip" data-state={s.state} title={s.state === 'ok' ? 'New order: call within ' + settings.slaCallMinutes + ' minutes' : `No call or note yet. The target is ${settings.slaCallMinutes} minutes.`}
      className={`inline-flex h-5 shrink-0 items-center gap-1 rounded-full px-1.5 text-[11px] font-semibold ${look} ${className}`}>
      <Clock className="h-3 w-3" aria-hidden />{text}
    </span>
  );
}

interface Props { order: { id: string; status: string; created_at: string; first_contact_at?: string | null; assigned_to?: string | null; assigned_name?: string | null }; disabled?: boolean }

/** Who has this order, and the call timer. Managers pick anyone; staff take the order for themselves or give it back. */
export default function OrderTeamBar({ order, disabled }: Props) {
  const { user } = useAuth();
  const boss = useIsOrderBoss();
  const { data: team } = useTeamMembers(boss);
  const assign = useAssignOrders();
  const { toast } = useToast();
  const mine = !!user && order.assigned_to === user.id;
  const set = (userId: string | null) => assign.mutate({ order_ids: [order.id], user_id: userId }, {
    onError: (e) => toast({ title: 'Not assigned', description: (e as Error).message, variant: 'destructive' }),
  });
  return (
    <div className="flex flex-wrap items-center gap-2 text-sm" data-testid="order-team-bar">
      <SlaChip order={order} className="h-6 px-2 text-xs" />
      <span className="inline-flex items-center gap-1.5 text-muted-foreground"><UserCheck className="h-4 w-4" aria-hidden />Assigned to:
        <b className="text-foreground">{order.assigned_name || 'nobody'}</b></span>
      {boss ? (
        <Select value={order.assigned_to ?? 'none'} onValueChange={(v) => set(v === 'none' ? null : v)} disabled={disabled || assign.isPending}>
          <SelectTrigger className="h-8 w-[170px]" aria-label="Assign order"><SelectValue placeholder="Assign…" /></SelectTrigger>
          <SelectContent>
            <SelectItem value="none">Nobody</SelectItem>
            {(team ?? []).map((m) => <SelectItem key={m.user_id} value={m.user_id}>{m.name}</SelectItem>)}
          </SelectContent>
        </Select>
      ) : mine ? (
        <Button size="sm" variant="outline" className="h-8" disabled={disabled || assign.isPending} onClick={() => set(null)}>Give back</Button>
      ) : !order.assigned_to ? (
        <Button size="sm" variant="outline" className="h-8" disabled={disabled || assign.isPending} onClick={() => user && set(user.id)}>
          {assign.isPending && <Loader2 className="mr-1.5 h-4 w-4 animate-spin" />}Take this order
        </Button>
      ) : null}
    </div>
  );
}
