import { FunctionsHttpError } from '@supabase/supabase-js';
import { supabase } from '@/integrations/supabase/client';

/** One call to /functions/v1/whatsapp; the server's own error message on failure. */
export async function whatsappCall<T = Record<string, unknown>>(body: Record<string, unknown>): Promise<T> {
  const { data, error } = await supabase.functions.invoke('whatsapp', { body });
  if (error) {
    let msg = error.message;
    if (error instanceof FunctionsHttpError) {
      try { const j = await error.context.json(); if (j?.error) msg = j.error; } catch { /* not JSON */ }
    }
    throw new Error(msg);
  }
  const err = (data as { error?: string } | null)?.error;
  if (err && (data as { success?: boolean }).success === false) throw new Error(err);
  return data as T;
}

/** Sends a message about one order to its customer right now, through the shop's linked WhatsApp. */
export const sendOrderWhatsApp = (orderId: string, text: string, kind: 'invoice' | 'notice', phone?: string) =>
  whatsappCall<{ success: boolean; result: string }>({ action: 'send_order', order_id: orderId, text, kind, ...(phone ? { phone } : {}) });

export const WA_STATUS_LABEL: Record<string, string> = {
  queued: 'Waiting', sending: 'Sending', sent: 'Sent', failed: 'Failed', no_whatsapp: 'No WhatsApp', expired: 'Expired',
};

export const WA_VARS = ['name', 'full_name', 'phone_local', 'order_number', 'address', 'items', 'items_priced', 'subtotal', 'shipping', 'discount', 'total', 'courier_rating', 'previous_orders', 'tracking_code', 'tracking_link', 'site_name', 'site_url', 'admin_url'];
