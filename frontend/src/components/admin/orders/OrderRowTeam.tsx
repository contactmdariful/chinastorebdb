import { Pin, UserCheck } from 'lucide-react';
import { usePinnedNotes } from '@/hooks/useOrderTeam';
import { SlaChip } from './OrderTeamBar';

type Row = { id: string; status: string; created_at: string; first_contact_at?: string | null; assigned_to?: string | null; assigned_name?: string | null };

/** Small badges on an order row: call timer, who has it, and a pinned note (hover to read it). */
export default function OrderRowTeam({ order }: { order: Row }) {
  const { data: pinned } = usePinnedNotes();
  const note = pinned?.find((p) => p.order_id === order.id);
  return (
    <>
      <SlaChip order={order} />
      {order.assigned_name && (
        <span title={`Assigned to ${order.assigned_name}`} data-testid="assignee-badge"
          className="inline-flex max-w-[8rem] items-center gap-1 truncate rounded-full bg-sky-100 px-1.5 py-0.5 text-[11px] font-semibold text-sky-800">
          <UserCheck className="h-3 w-3 shrink-0" aria-hidden /><span className="truncate">{order.assigned_name}</span>
        </span>
      )}
      {note && (
        <span title={`${note.user_name}: ${note.body}`} aria-label={`Pinned note: ${note.body}`} data-testid="pinned-badge"
          className="inline-flex items-center rounded-full bg-amber-100 p-1 text-amber-800"><Pin className="h-3 w-3" aria-hidden /></span>
      )}
    </>
  );
}
