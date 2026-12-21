import { useQuery } from '@tanstack/react-query';
import { supabase } from '@/integrations/supabase/client';
import { useShippingRates } from '@/hooks/useSettings';

/** Pure rule shared by UI: delivery is free only when EVERY cart product is free-shipping. */
export const isCartFreeShipping = (productIds: string[], freeIds: Set<string>) =>
  productIds.length > 0 && productIds.every((id) => freeIds.has(id));

/** Mirrors the server rule in place_storefront_order (server stays the source of truth). */
export const useCartFreeShipping = (productIds: string[]) => {
  const ids = Array.from(new Set(productIds)).sort();
  const { data } = useQuery({
    queryKey: ['cart-free-shipping', ids],
    enabled: ids.length > 0,
    staleTime: 60_000,
    queryFn: async () => {
      const { data, error } = await supabase
        .from('products')
        .select('id, free_shipping')
        .in('id', ids);
      if (error) throw error;
      return new Set((data || []).filter((p: any) => p.free_shipping).map((p: any) => p.id as string));
    },
  });
  const { data: rates } = useShippingRates();
  return (rates?.free_delivery_enabled ?? true) && isCartFreeShipping(ids, data ?? new Set());
};
