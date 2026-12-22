/** "order.pickup-requested", "Pickup_Requested" and "Pickup Requested" are one status. */
export function statusKey(status: string): string {
  return status.trim().toLowerCase().replace(/^(order|parcel)\./, '').replace(/[\s_-]+/g, '_');
}
/** The courier's own status, made readable: "order.pickup-requested" → "Pickup Requested". */
export function courierStatusLabel(status: string): string {
  const key = statusKey(status);
  return key ? key.split('_').map((w) => w.charAt(0).toUpperCase() + w.slice(1)).join(' ') : status;
}

/** Presentation only: a message, opaque rider ID or booking is not pickup evidence. */
export function courierStatusKind(status: string): string {
  const key = statusKey(status);
  const known = ['pending', 'in_review', 'picked', 'pickup', 'in_transit', 'out_for_delivery', 'delivered',
    'partial_delivered', 'partial_delivery', 'returned', 'return_in_transit', 'returned_to_merchant',
    'cancelled', 'hold', 'delivered_approval_pending', 'partial_delivered_approval_pending',
    'cancelled_approval_pending', 'unknown_approval_pending'];
  return known.includes(key) ? key : 'unknown';
}

export function courierEventTime(value: unknown): string | null {
  if (typeof value !== 'string' || !/^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}(?:\.\d+)?(?:Z|[+-]\d{2}:\d{2})$/.test(value)) return null;
  const [year, month, day] = value.slice(0, 10).split('-').map(Number);
  if (month < 1 || month > 12 || day < 1 || day > new Date(Date.UTC(year, month, 0)).getUTCDate()) return null;
  if (Number(value.slice(11, 13)) > 23 || Number(value.slice(14, 16)) > 59 || Number(value.slice(17, 19)) > 59) return null;
  return Number.isFinite(Date.parse(value)) ? new Date(value).toISOString() : null;
}

export interface CourierDisplayEvent { status: string; timestamp: string | null; note: string | null }
function text(value: unknown): string | null {
  return typeof value === 'string' && value.trim() ? value.trim().slice(0, 1000) : null;
}
export function courierDisplayHistory(details: unknown, courier: string, consignment: string): CourierDisplayEvent[] {
  const obj = details && typeof details === 'object' && !Array.isArray(details) ? details as Record<string, unknown> : null;
  const steadfast = courier.toLowerCase() === 'steadfast';
  const source = steadfast ? obj?.tracking : Array.isArray(details) ? details : obj?.history ?? obj?.timeline ?? obj?.tracking_history;
  if (!Array.isArray(source)) return [];
  return source.slice(0, 200).flatMap((value): CourierDisplayEvent[] => {
    if (!value || typeof value !== 'object' || Array.isArray(value)) return [];
    const row = value as Record<string, unknown>;
    if (steadfast && String(row.consignment_id ?? '') !== consignment) return [];
    return [{
      status: steadfast ? 'Courier update' : text(row.status) ?? 'Courier update',
      timestamp: courierEventTime(row.timestamp ?? row.created_at ?? row.date),
      note: text(steadfast ? row.text : row.note ?? row.remarks ?? row.message),
    }];
  }).sort((a, b) => (b.timestamp ? Date.parse(b.timestamp) : -Infinity) - (a.timestamp ? Date.parse(a.timestamp) : -Infinity));
}