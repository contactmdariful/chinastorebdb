import { supabase } from '@/integrations/supabase/client';

export interface ManualOrderRequest {
  name: string;
  phone: string;
  address: string;
  shipping_zone: string;
  discount_amount: number;
  discount_note: string | null;
  notes: string | null;
  fb_click_id: string | null;
  fb_source: string | null;
  src_channel?: string;
  fbp: string | null;
  fbc: string | null;
  items: Array<{ product_id: string; variant_id: string; quantity: number }>;
}

export async function createManualOrder(request: ManualOrderRequest) {
  // Temporary typed boundary for the approval-pending RPC; generated database types must not be hand-edited.
  const rpc = supabase.rpc.bind(supabase) as unknown as (
    name: 'admin_create_order', args: { _request: ManualOrderRequest },
  ) => Promise<{ data: unknown; error: { message: string; code?: string } | null }>;
  const { data, error } = await rpc('admin_create_order', { _request: request });
  if (error) {
    if (error.code === 'PGRST202') throw new Error('Secure order creation is awaiting the approved database update. No order was created.');
    throw new Error(error.message);
  }
  const result = data as { id?: string; order_number?: string; subtotal?: number; shipping_cost?: number; total?: number } | null;
  if (!result?.id || !result.order_number || typeof result.total !== 'number' || typeof result.shipping_cost !== 'number') {
    throw new Error('The saved order response is incomplete. Check Orders before trying again.');
  }
  return result;
}