import { useEffect, useState } from 'react';
import { useQuery } from '@tanstack/react-query';
import { supabase } from '@/integrations/supabase/client';
import { phoneSearchPiece } from '@/lib/adminPhone';

export interface CustomerHit {
  id: string; name: string; phone: string; address: string | null;
  total_orders: number; is_blocked: boolean; block_reason: string | null;
}

/** Saved customers matching a typed phone number or name (staff only; at most 6). */
export function useCustomerLookup(term: string, enabled = true) {
  const [debounced, setDebounced] = useState('');
  useEffect(() => {
    const t = setTimeout(() => setDebounced(term.trim()), 250);
    return () => clearTimeout(t);
  }, [term]);

  const looksLikePhone = /^[\d\s+\-০-৯]+$/.test(debounced);
  const piece = looksLikePhone ? phoneSearchPiece(debounced) : null;
  const text = !looksLikePhone && debounced.length >= 2 ? debounced.replace(/[%,()*]/g, ' ').trim() : '';
  const filter = piece ? `phone.ilike.%${piece}%` : text ? `name.ilike.%${text}%` : '';

  return useQuery({
    queryKey: ['admin-customer-lookup', filter],
    enabled: enabled && !!filter,
    staleTime: 30_000,
    queryFn: async () => {
      const { data, error } = await supabase
        .from('customers')
        .select('id, name, phone, address, total_orders, is_blocked, block_reason')
        .eq('is_deleted', false)
        .or(filter)
        .order('total_orders', { ascending: false })
        .limit(6);
      if (error) throw error;
      return (data || []) as CustomerHit[];
    },
  });
}
