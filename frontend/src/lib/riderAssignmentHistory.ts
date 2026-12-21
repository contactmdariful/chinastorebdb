/** Assignment snapshots are supplied by the staged server model, never inferred from history text. */
export interface RiderHistoryEvent {
  id: string;
  parcel_id: string;
  rider_name?: string | null;
  rider_phone?: string | null;
  rider_note?: string | null;
  rider_assigned_at?: string | null;
  rider_assignment_changed?: boolean;
  rider_update_applied?: boolean;
  provider_event_at: string | null;
  received_at: string;
  source: string;
}

export function riderHistoryForParcel(events: RiderHistoryEvent[], parcelId: string): RiderHistoryEvent[] {
  return events.filter((event) => event.parcel_id === parcelId &&
    (event.rider_name || event.rider_phone || event.rider_note || event.rider_assignment_changed))
    .sort((a, b) => {
      const time = (event: RiderHistoryEvent) => Date.parse(event.provider_event_at ?? event.received_at);
      return time(b) - time(a) || b.received_at.localeCompare(a.received_at) || b.id.localeCompare(a.id);
    });
}