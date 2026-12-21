import { useMutation } from '@tanstack/react-query';
import { supabase } from '@/integrations/supabase/client';
import { useToast } from '@/hooks/use-toast';
import { FunctionsHttpError } from '@supabase/supabase-js';
import { sendPurchase } from '@/lib/metaPurchaseSend';

interface SendNotificationParams {
  order_id: string;
  new_status: string;
  tracking_code?: string;
}

export const useSendOrderNotification = () => {
  const { toast } = useToast();

  return useMutation({
    mutationFn: async (params: SendNotificationParams) => {
      // A genuine confirmation also sends the order's one Meta Purchase; it never blocks or fails the SMS.
      if (params.new_status === 'confirmed') void sendPurchase(params.order_id).catch(() => undefined);
      const { data, error } = await supabase.functions.invoke('order-status-notification', {
        body: params,
      });

      if (error) {
        const detail = error instanceof FunctionsHttpError ? await error.context.text() : error.message;
        throw new Error(detail);
      }
      if (data?.success === false) throw new Error(data.error || 'SMS provider rejected the notification');
      return data;
    },
    onSuccess: (data) => {
      if (data?.success && !data?.skipped) {
        toast({
          title: 'SMS notification sent',
          description: 'Customer has been notified about the status change',
        });
      }
    },
    onError: (error) => {
      console.error('Failed to send SMS notification:', error);
      toast({ title: 'Order saved, SMS failed', description: 'Check SMS logs and notification settings. The order change was saved.', variant: 'destructive' });
    },
  });
};
