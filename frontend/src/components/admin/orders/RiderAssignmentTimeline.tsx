import { format } from '@/lib/bdDate';
import { riderHistoryForParcel, type RiderHistoryEvent } from '@/lib/riderAssignmentHistory';

const when = (value: string | null | undefined) => {
  if (!value || !Number.isFinite(Date.parse(value))) return 'Not available';
  return format(new Date(value), 'dd MMM yyyy, h:mm a');
};
const sources: Record<string, string> = { webhook: 'Courier webhook', polling: 'Auto sync', manual: 'Staff' };

/** Read-only timeline in the existing OFF-gated courier panel; no requests or inferred attribution. */
export default function RiderAssignmentTimeline({ events, parcelId }: { events: RiderHistoryEvent[]; parcelId: string }) {
  const history = riderHistoryForParcel(events, parcelId);
  return (
    <section aria-label="Rider assignment history" className="min-w-0 space-y-2">
      <h4 className="text-sm font-medium">Rider assignment history</h4>
      {history.length === 0 ? <p className="text-xs text-muted-foreground">No rider assignments recorded.</p> : (
        <ol className="space-y-3 border-l pl-3">
          {history.map((event) => (
            <li key={event.id} className="min-w-0 space-y-1 break-words text-xs">
              <p className="font-medium">{event.rider_update_applied
                ? event.rider_assignment_changed ? 'Rider assigned' : 'Rider update'
                : 'Rider observation · not applied'}</p>
              <p>{event.rider_name || 'Name not available'} · {event.rider_phone || 'Phone not available'}</p>
              <p className="whitespace-pre-wrap">Note: {event.rider_note || 'Not available'}</p>
              <p className="text-muted-foreground">Assigned: {when(event.rider_assigned_at)}</p>
              <p className="text-muted-foreground">
                {event.provider_event_at ? `Event: ${when(event.provider_event_at)}` : 'Event time not available'}
                {' · '}Received: {when(event.received_at)}{' · '}{sources[event.source] ?? 'Unknown source'}
              </p>
            </li>
          ))}
        </ol>
      )}
    </section>
  );
}