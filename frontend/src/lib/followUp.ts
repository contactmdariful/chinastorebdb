import { supabase } from '@/integrations/supabase/client';

type Rpc = (fn: string, args: Record<string, unknown>) => Promise<{ data: unknown; error: { message: string } | null }>;
const rpc = supabase.rpc.bind(supabase) as unknown as Rpc;

/** Pending order → Follow-up calls queue (the status stays Pending). */
export async function setFollowUp(orderId: string, f: { reason: string; at: Date; note?: string }) {
  const { error } = await rpc('staff_set_follow_up', { _order_id: orderId, _reason: f.reason, _follow_up_at: f.at.toISOString(), _note: f.note || null });
  if (error) throw new Error(error.message);
}

/** Follow-up → back to the New queue. */
export async function clearFollowUp(orderId: string) {
  const { error } = await rpc('staff_set_follow_up', { _order_id: orderId, _clear: true });
  if (error) throw new Error(error.message);
}

/** Admin: a parcel marked Delivered by mistake goes back to its status before delivery. */
export async function undoDelivery(orderId: string, reason?: string) {
  const { error } = await rpc('admin_undo_delivery', { _order_id: orderId, _reason: reason ?? '' });
  if (error) throw new Error(error.message);
}
