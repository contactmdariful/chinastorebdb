import { useState } from 'react';
import { useQuery } from '@tanstack/react-query';
import { supabase } from '@/integrations/supabase/client';
import {
  Dialog,
  DialogContent,
  DialogHeader,
  DialogTitle,
  DialogFooter,
} from '@/components/ui/dialog';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from '@/components/ui/select';
import { Truck, Loader2, SkipForward } from 'lucide-react';
import { Order } from '@/types/database';
import { courierOpsActive } from '@/lib/lifecycleFeature';
import { fetchCodBreakdown } from '@/lib/courierOps';
import CourierLocationPicker from '@/components/admin/CourierLocationPicker';
import { courierProvider, isLocationRequired } from '@/lib/couriers';

interface ShippingConfirmModalProps {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  order: Order | null;
  onConfirm: (orderId: string, courierId?: string, courierCode?: string, trackingCode?: string, location?: Record<string, string>) => Promise<string | null | void> | void;
  onSkip: (orderId: string) => void;
  isLoading?: boolean;
}

const ShippingConfirmModal = ({
  open,
  onOpenChange,
  order,
  onConfirm,
  onSkip,
  isLoading = false,
}: ShippingConfirmModalProps) => {
  const [selectedCourier, setSelectedCourier] = useState('');
  const [trackingCode, setTrackingCode] = useState('');
  const [sending, setSending] = useState(false);
  const [sendError, setSendError] = useState<string | null>(null);
  const [location, setLocation] = useState<Record<string, string>>({});
  const busy = isLoading || sending;

  const opsReview = courierOpsActive();
  const { data: codInfo } = useQuery({
    queryKey: ['courier-cod', order?.id],
    queryFn: () => fetchCodBreakdown(order!.id),
    enabled: opsReview && open && !!order?.id,
  });
  const { data: couriers } = useQuery({
    queryKey: ['active-couriers-shipping'],
    queryFn: async () => {
      const { data, error } = await supabase
        .from('couriers')
        .select('id, name, code, is_active')
        .eq('is_active', true)
        .order('name');
      if (error) throw error;
      return data;
    },
    enabled: open,
  });

  const steadfastId = couriers?.find((c) => c.code?.toLowerCase() === 'steadfast')?.id;
  if (opsReview && open && !selectedCourier && steadfastId) setSelectedCourier(steadfastId);

  const provider = courierProvider(couriers?.find((c) => c.id === selectedCourier)?.code);

  const handleClose = () => {
    if (!busy) {
      setSendError(null);
      setSelectedCourier('');
      setTrackingCode('');
      setLocation({});
      onOpenChange(false);
    }
  };

  const handleConfirm = async () => {
    if (!order || busy) return;
    const courier = couriers?.find(c => c.id === selectedCourier);
    const missing = provider?.locations.find((l) => isLocationRequired(l, location) && !location[l.key]);
    if (missing) {
      setSendError(missing.requiredWith ? `${missing.label} বাছাই করুন, অথবা City খালি রাখুন` : `${missing.label} বাছাই করুন`);
      return;
    }
    setSending(true);
    setSendError(null);
    try {
      const err = await onConfirm(order.id, selectedCourier || undefined, courier?.code || undefined, trackingCode || undefined,
        provider?.locations.length ? location : undefined);
      if (typeof err === 'string' && err) {
        setSendError(err);
        return;
      }
      setSelectedCourier('');
      setTrackingCode('');
      setLocation({});
    } catch (e) {
      setSendError(e instanceof Error ? e.message : 'Shipping failed');
    } finally {
      setSending(false);
    }
  };

  const handleSkip = () => {
    if (!order) return;
    onSkip(order.id);
    setSelectedCourier('');
    setTrackingCode('');
  };

  if (!order) return null;

  return (
    <Dialog open={open} onOpenChange={handleClose}>
      <DialogContent className="max-h-[90vh] max-w-md overflow-y-auto">
        <DialogHeader>
          <DialogTitle className="flex items-center gap-2">
            <Truck className="h-5 w-5" />
            Ship Order - {order.order_number}
          </DialogTitle>
        </DialogHeader>

        <div className="space-y-4 py-2">
          <div className="bg-muted/50 rounded-lg p-3 text-sm space-y-1">
            <div className="flex justify-between">
              <span className="text-muted-foreground">Customer</span>
              <span className="font-medium">{order.customer_name}</span>
            </div>
            <div className="flex justify-between">
              <span className="text-muted-foreground">Phone</span>
              <span>{order.customer_phone}</span>
            </div>
            <div className="flex justify-between">
              <span className="text-muted-foreground">Total</span>
              <span className="font-medium">৳{order.total}</span>
            </div>
            {opsReview && (
              <>
                <div className="flex justify-between gap-4">
                  <span className="text-muted-foreground">Address</span>
                  <span className="text-right">{order.customer_address}</span>
                </div>
                <div className="flex justify-between">
                  <span className="text-muted-foreground">Advance Paid</span>
                  <span>{codInfo?.valid ? `৳${codInfo.advance_paid}` : 'Checking…'}</span>
                </div>
                <div className="flex justify-between">
                  <span className="text-muted-foreground">Courier COD</span>
                  <span className="font-medium">{codInfo?.valid ? `৳${codInfo.courier_cod}` : 'Checking…'}</span>
                </div>
                <div className="flex justify-between gap-4">
                  <span className="text-muted-foreground">Instructions</span>
                  <span className="text-right">{order.notes || 'None'}</span>
                </div>
                <p className="pt-1 text-xs text-muted-foreground">Booking puts the order in Waiting for Pickup. It becomes Shipped only when the courier confirms pickup.</p>
              </>
            )}
          </div>

          <div className="space-y-2">
            <label className="text-sm font-medium">Courier Service</label>
            <Select value={selectedCourier} onValueChange={(v) => { setSelectedCourier(v); setLocation({}); setSendError(null); }}>
              <SelectTrigger>
                <SelectValue placeholder="Select courier (optional)" />
              </SelectTrigger>
              <SelectContent className="bg-background border shadow-lg z-50">
                {couriers?.map((courier) => (
                  <SelectItem key={courier.id} value={courier.id}>
                    {courier.name}
                  </SelectItem>
                ))}
              </SelectContent>
            </Select>
          </div>

          {provider && provider.locations.length > 0 && (
            <CourierLocationPicker provider={provider} value={location} onChange={setLocation} />
          )}

          <div className="space-y-2">
            <label className="text-sm font-medium">Tracking Code</label>
            <Input
              placeholder="Enter tracking code (optional)"
              value={trackingCode}
              onChange={(e) => setTrackingCode(e.target.value)}
            />
          </div>
        </div>

        {sending && (
          <div className="flex items-center gap-2 rounded-md border border-primary/30 bg-primary/10 px-3 py-2 text-sm text-primary" role="status">
            <Loader2 className="h-4 w-4 animate-spin" />
            কুরিয়ারে পাঠানো হচ্ছে... অনুগ্রহ করে অপেক্ষা করুন
          </div>
        )}
        {sendError && !sending && (
          <div className="rounded-md border border-destructive/30 bg-destructive/10 px-3 py-2 text-sm text-destructive" role="alert">
            পাঠানো যায়নি: {sendError}
          </div>
        )}

        <DialogFooter className="flex gap-2 sm:gap-0">
          <Button
            variant="outline"
            onClick={handleSkip}
            disabled={busy}
            className="gap-1"
          >
            <SkipForward className="h-4 w-4" />
            Skip & Ship
          </Button>
          <Button
            onClick={handleConfirm}
            disabled={busy}
            className="gap-1"
          >
            {busy ? (
              <Loader2 className="h-4 w-4 animate-spin" />
            ) : (
              <Truck className="h-4 w-4" />
            )}
            {sending ? 'Sending...' : 'Confirm & Ship'}
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
};

export default ShippingConfirmModal;
