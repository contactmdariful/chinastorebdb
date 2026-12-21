import { LIFECYCLE_3C_ENABLED } from '@/lib/lifecycleFeature';
import { bookingToast, type BookingResponse } from '@/lib/lifecycleActions';
import { useMutation, useQueryClient } from '@tanstack/react-query';
import { supabase } from '@/integrations/supabase/client';
import { useToast } from '@/hooks/use-toast';
import { checkCourierStatusAfterBooking } from '@/lib/courierCheckAfterBooking';
import { BACKEND_URL } from '@/integrations/supabase/backend';

interface ConsignmentRequest {
  order_id: string;
  courier_code: string;
  recipient_name: string;
  recipient_phone: string;
  recipient_address: string;
  recipient_city?: string;
  recipient_zone?: string;
  recipient_area?: string;
  amount_to_collect: number;
  item_weight?: number;
  item_description?: string;
  special_instruction?: string;
  store_id?: string;
}

interface TrackingRequest {
  courier_code: string;
  consignment_id?: string;
  tracking_code?: string;
}

interface ConsignmentResponse {
  success: boolean;
  consignment_id: string;
  tracking_code: string;
  courier: string;
}

interface TrackingResponse {
  success: boolean;
  status: string;
  details: unknown;
  courier: string;
}

const SUPABASE_URL = BACKEND_URL;

export const useCreateConsignment = () => {
  const { toast } = useToast();
  const queryClient = useQueryClient();

  return useMutation({
    mutationFn: async (request: ConsignmentRequest): Promise<ConsignmentResponse> => {
      const { data: { session } } = await supabase.auth.getSession();
      
      if (!session?.access_token) {
        throw new Error('Authentication required');
      }

      const response = await fetch(
        `${SUPABASE_URL}/functions/v1/courier/create-consignment`,
        {
          method: 'POST',
          headers: {
            'Content-Type': 'application/json',
            'Authorization': `Bearer ${session.access_token}`,
          },
          body: JSON.stringify(request),
        }
      );

      if (LIFECYCLE_3C_ENABLED) {
        // Phase 3C-A: only an explicit "booked" answer with a consignment ID counts; 202 = unclear.
        const body = (await response.json().catch(() => ({ success: false, error: 'Courier answer unreadable' }))) as BookingResponse;
        if (body.outcome !== 'booked' || !body.consignment_id) {
          queryClient.invalidateQueries({ queryKey: ['admin-orders'] });
          throw new Error(bookingToast(body).description);
        }
        return body as unknown as ConsignmentResponse;
      }

      if (!response.ok) {
        const error = await response.json();
        throw new Error(error.error || 'Failed to create consignment');
      }

      return response.json();
    },
    onSuccess: (data, request) => {
      checkCourierStatusAfterBooking(request.order_id, queryClient);
      toast(LIFECYCLE_3C_ENABLED
        ? { title: 'Booked — waiting for pickup', description: `Consignment ${data.consignment_id}` }
        : { title: 'Consignment Created', description: `Tracking code: ${data.tracking_code}` });
      queryClient.invalidateQueries({ queryKey: ['admin-orders'] });
    },
    onError: (error) => {
      toast({
        title: 'Failed to create consignment',
        description: error.message,
        variant: 'destructive',
      });
    },
  });
};

export const useTrackConsignment = () => {
  const { toast } = useToast();

  return useMutation({
    mutationFn: async (request: TrackingRequest): Promise<TrackingResponse> => {
      const { data: { session } } = await supabase.auth.getSession();
      
      if (!session?.access_token) {
        throw new Error('Authentication required');
      }

      const response = await fetch(
        `${SUPABASE_URL}/functions/v1/courier/track`,
        {
          method: 'POST',
          headers: {
            'Content-Type': 'application/json',
            'Authorization': `Bearer ${session.access_token}`,
          },
          body: JSON.stringify(request),
        }
      );

      if (!response.ok) {
        const error = await response.json();
        throw new Error(error.error || 'Failed to track consignment');
      }

      return response.json();
    },
    onError: (error) => {
      toast({
        title: 'Failed to track consignment',
        description: error.message,
        variant: 'destructive',
      });
    },
  });
};
