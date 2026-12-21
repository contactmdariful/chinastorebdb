import { courierEventTime } from '@/lib/courierTrackingDisplay';

export interface AssignedRiderFields {
  rider_name?: string | null;
  rider_phone?: string | null;
  rider_note?: string | null;
  rider_assigned_at?: string | null;
}
const present = (value: string | null | undefined) => value?.trim() || null;

/** Current parcel snapshot only. Older assignments and message text are never fallbacks. */
export function assignedRiderView(parcel: AssignedRiderFields) {
  return {
    name: present(parcel.rider_name),
    phone: present(parcel.rider_phone),
    note: present(parcel.rider_note),
    assignedAt: courierEventTime(parcel.rider_assigned_at),
  };
}