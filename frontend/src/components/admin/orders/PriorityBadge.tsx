import { format } from '@/lib/bdDate';
import type { PriorityLevel } from '@/lib/recoveryPriority';

/** "Call first" marker on an incomplete order: High or Low (normal shows nothing). The score and reasons are in the tooltip. */
export default function PriorityBadge({ p }: { p: { score: number; level: PriorityLevel; reasons: string[] } }) {
  if (p.level === 'normal') return null;
  const high = p.level === 'high';
  return (
    <span data-testid="priority-badge" title={`Priority ${p.score}/100${p.reasons.length ? ': ' + p.reasons.join(', ') : ''}`}
      className={`inline-flex h-5 items-center rounded-full px-1.5 text-[11px] font-semibold ${high ? 'bg-emerald-100 text-emerald-800' : 'bg-zinc-100 text-zinc-600'}`}>
      {high ? 'Call first' : 'Low priority'}
    </span>
  );
}

/** "Call back 5:00 PM": the next call set on an incomplete order; red once the time has come. */
export function CallBackBadge({ at }: { at?: string | null }) {
  if (!at) return null;
  const when = new Date(at.includes('T') ? at : `${at.replace(' ', 'T')}Z`);
  if (Number.isNaN(when.getTime())) return null;
  const due = when.getTime() <= Date.now();
  return (
    <span data-testid="callback-badge" title={`Next call: ${format(when, 'EEE dd MMM, h:mm a')}`}
      className={`inline-flex h-5 items-center rounded-full px-1.5 text-[11px] font-semibold ${due ? 'bg-red-100 text-red-700' : 'bg-sky-100 text-sky-800'}`}>
      {due ? 'Call back now' : `Call back ${format(when, 'h:mm a')}`}
    </span>
  );
}
