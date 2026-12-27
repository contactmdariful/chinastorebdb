/**
 * Trash → delete for good. Mirrors the server rule (OrderStock::purgeBlock, admin_purge_orders); the server decides.
 * Only orders the courier never picked up can go: Incomplete, Pending, Confirmed, cancelled before pickup.
 */
export const PURGE_ROLES = ['super_admin', 'admin', 'manager'];

export const canPurgeOrders = (roles: string[]) => roles.some((r) => PURGE_ROLES.includes(r));

const OUT = ['shipped', 'partial_delivered', 'delivered', 'returned'];

export type PurgeBlock = 'not_in_trash' | 'went_out' | 'booking_unresolved' | 'cancel_first' | 'has_payment';

export interface PurgeOrder {
  status: string;
  is_deleted?: boolean | null;
  consignment_id?: string | null;
  booking_status?: string | null;
  advance_payment_status?: string | null;
  stock_out_at?: string | null;
}

export function purgeBlock(o: PurgeOrder): PurgeBlock | null {
  if (!o.is_deleted) return 'not_in_trash';
  if (o.stock_out_at || OUT.includes(o.status)) return 'went_out';
  if (o.booking_status === 'booking' || o.booking_status === 'uncertain') return 'booking_unresolved';
  if ((o.consignment_id || o.booking_status === 'booked') && o.status !== 'cancelled') return 'cancel_first';
  if (o.advance_payment_status === 'paid') return 'has_payment';
  return null;
}

export const PURGE_BLOCK_TEXT: Record<PurgeBlock, string> = {
  not_in_trash: 'Move it to Trash first',
  went_out: 'The courier took it; kept for the accounts',
  booking_unresolved: 'The courier booking is not settled yet',
  cancel_first: 'Booked with a courier: cancel the order first (with the courier too)',
  has_payment: 'Has an advance payment; kept',
};
