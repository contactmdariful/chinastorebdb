import { useQuery } from '@tanstack/react-query';
import { supabase } from '@/integrations/supabase/client';

export interface PaymentProvider { id: string; label: string; logo_url: string | null }

/** Providers the store owner switched on and filled in (Settings → Payment Gateways). Empty means Cash on Delivery only. */
export function usePaymentProviders() {
  return useQuery({
    queryKey: ['payment-providers'],
    staleTime: 5 * 60_000,
    retry: false,
    queryFn: async (): Promise<PaymentProvider[]> => {
      try {
        const { data, error } = await supabase.functions.invoke('payment-gateway', { body: { action: 'providers' } });
        if (error || !data?.success || !Array.isArray(data.providers)) return [];
        return data.providers as PaymentProvider[];
      } catch { return []; }
    },
  });
}

/** Asks the server to start a payment for a placed order. Returns the provider's page address, or null (the order stays Cash on Delivery). */
export async function startOnlinePayment(orderId: string, provider: string): Promise<string | null> {
  try {
    const { data, error } = await supabase.functions.invoke('payment-gateway', { body: { action: 'create', provider, order_id: orderId } });
    if (error || !data?.success || typeof data.payment_url !== 'string') return null;
    return /^https:\/\//i.test(data.payment_url) ? data.payment_url : null;
  } catch { return null; }
}
