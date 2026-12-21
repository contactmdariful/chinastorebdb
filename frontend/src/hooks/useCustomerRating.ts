import { useRef, useState } from 'react';
import { supabase } from '@/integrations/supabase/client';

export interface CourierStats {
  success: number;
  cancel: number;
  total: number;
}

export interface CustomerRating {
  success: boolean;
  rating: number;
  totalDeliveries: number;
  successfulDeliveries: number;
  failedDeliveries: number;
  returnedDeliveries: number;
  message?: string;
  source?: 'courier' | 'internal' | 'new_customer';
  isFallback?: boolean;
  cached?: boolean;
  courierData?: {
    steadfast?: CourierStats;
    pathao?: CourierStats;
    redx?: CourierStats;
  };
}

export const useCustomerRating = () => {
  const [isLoading, setIsLoading] = useState(false);
  const [rating, setRating] = useState<CustomerRating | null>(null);
  const [error, setError] = useState<string | null>(null);
  const requestRef = useRef(0);
  const inFlightRef = useRef(new Map<string, Promise<CustomerRating>>());
  const cacheRef = useRef(new Map<string, { value: CustomerRating; expires: number }>());

  const checkCustomerRating = async (phone: string): Promise<CustomerRating | null> => {
    const normalized = phone.replace(/\D/g, '');
    const request = ++requestRef.current;
    const cached = cacheRef.current.get(normalized);
    if (cached && cached.expires > Date.now()) {
      setRating(cached.value);
      return cached.value;
    }
    setIsLoading(true);
    setError(null);
    
    try {
      let pending = inFlightRef.current.get(normalized);
      if (!pending) {
        pending = supabase.functions.invoke('check-courier-history', { body: { phone } })
          .then(({ data, error: fnError }) => {
            if (fnError) throw new Error(fnError.message);
            if (!data || data.success === false) throw new Error(data?.message || 'Rating unavailable');
            return data as CustomerRating;
          })
          .finally(() => inFlightRef.current.delete(normalized));
        inFlightRef.current.set(normalized, pending);
      }
      const result = await pending;
      cacheRef.current.set(normalized, { value: result, expires: Date.now() + 15 * 60_000 });
      if (request === requestRef.current) setRating(result);
      return result;
    } catch (err) {
      const message = err instanceof Error ? err.message : 'Failed to check customer rating';
      if (request === requestRef.current) setError(message);
      // Return default rating for new customers - 50% (below threshold for safety)
      const defaultRating: CustomerRating = {
        success: true,
        rating: 50,
        totalDeliveries: 0,
        successfulDeliveries: 0,
        failedDeliveries: 0,
        returnedDeliveries: 0,
        source: 'new_customer',
        isFallback: true,
      };
      if (request === requestRef.current) setRating(defaultRating);
      return defaultRating;
    } finally {
      if (request === requestRef.current) setIsLoading(false);
    }
  };

  const reset = () => {
    requestRef.current += 1;
    setRating(null);
    setError(null);
  };

  return {
    isLoading,
    rating,
    error,
    checkCustomerRating,
    reset,
  };
};
