import { useState, useEffect } from 'react';
import {
  Dialog,
  DialogContent,
  DialogHeader,
  DialogTitle,
} from '@/components/ui/dialog';
import { Badge } from '@/components/ui/badge';
import { Skeleton } from '@/components/ui/skeleton';
import { ScrollArea } from '@/components/ui/scroll-area';
import { 
  Package, 
  Truck, 
  MapPin, 
  CheckCircle2, 
  Clock, 
  AlertCircle,
  Phone,
  User
} from 'lucide-react';
import { format } from '@/lib/bdDate';
import { useTrackConsignment } from '@/hooks/useCourier';
import { Button } from '@/components/ui/button';
import { courierStatusKind, courierStatusLabel, courierDisplayHistory, type CourierDisplayEvent } from '@/lib/courierTrackingDisplay';

interface TrackingModalProps {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  order: {
    order_number: string;
    customer_name: string;
    customer_phone: string;
    consignment_id: string | null;
    tracking_code: string | null;
  };
  courierCode: string;
  courierName: string;
}

const statusIcons: Record<string, React.ReactNode> = {
  pending: <Clock className="h-4 w-4" />,
  picked: <Package className="h-4 w-4" />,
  in_transit: <Truck className="h-4 w-4" />,
  out_for_delivery: <MapPin className="h-4 w-4" />,
  delivered: <CheckCircle2 className="h-4 w-4" />,
  returned: <AlertCircle className="h-4 w-4" />,
  cancelled: <AlertCircle className="h-4 w-4" />,
};

const statusColors: Record<string, string> = {
  pending: 'bg-muted text-muted-foreground',
  picked: 'bg-primary text-primary-foreground',
  in_transit: 'bg-primary text-primary-foreground',
  out_for_delivery: 'bg-secondary text-secondary-foreground',
  delivered: 'bg-primary text-primary-foreground',
  returned: 'bg-destructive text-destructive-foreground',
  cancelled: 'bg-muted text-muted-foreground',
};
const getStatusKey = courierStatusKind;

const TrackingModal = ({
  open,
  onOpenChange,
  order,
  courierCode,
  courierName,
}: TrackingModalProps) => {
  const { mutate } = useTrackConsignment();
  const [retry, setRetry] = useState(0);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const requestKey = `${courierCode}:${order.consignment_id}:${order.tracking_code}`;
  const [trackingData, setTrackingData] = useState<{
    requestKey: string;
    status: string;
    events: CourierDisplayEvent[];
  } | null>(null);
  const visibleData = trackingData?.requestKey === requestKey ? trackingData : null;

  useEffect(() => {
    let active = true;
    setTrackingData(null);
    setError(null);
    setLoading(false);
    if (open && order.consignment_id) {
      setLoading(true);
      mutate(
        {
          courier_code: courierCode,
          consignment_id: order.consignment_id,
          tracking_code: order.tracking_code || undefined,
        },
        {
          onSuccess: (data) => {
            if (!active) return;
            const events = courierDisplayHistory(data.details, courierCode, order.consignment_id ?? '');
            setTrackingData({
              requestKey,
              status: data.status,
              events,
            });
            setLoading(false);
          },
          onError: () => { if (active) { setError('Tracking could not be loaded.'); setLoading(false); } },
        }
      );
    }
    return () => { active = false; };
  }, [open, requestKey, courierCode, order.consignment_id, order.tracking_code, mutate, retry]);

  const formatTimestamp = (timestamp: string | null) => {
    if (!timestamp) return 'Time not provided';
    try {
      return format(new Date(timestamp), 'MMM dd, yyyy • hh:mm a');
    } catch {
      return timestamp;
    }
  };

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="max-w-md max-h-[85vh] flex flex-col">
        <DialogHeader>
          <DialogTitle className="flex items-center gap-2">
            <Truck className="h-5 w-5" />
            Delivery Tracking
          </DialogTitle>
        </DialogHeader>

        {/* Order Info */}
        <div className="bg-muted/50 rounded-lg p-3 space-y-2">
          <div className="flex items-center justify-between">
            <span className="text-sm text-muted-foreground">Order</span>
            <span className="font-mono text-sm font-medium">{order.order_number}</span>
          </div>
          <div className="flex items-center justify-between">
            <span className="text-sm text-muted-foreground">Courier</span>
            <Badge variant="outline">{courierName}</Badge>
          </div>
          {order.tracking_code && (
            <div className="flex items-center justify-between">
              <span className="text-sm text-muted-foreground">Tracking ID</span>
              <span className="font-mono text-xs">{order.tracking_code}</span>
            </div>
          )}
          <div className="flex items-center gap-4 pt-1 border-t">
            <div className="flex items-center gap-1.5 text-sm">
              <User className="h-3.5 w-3.5 text-muted-foreground" />
              <span>{order.customer_name}</span>
            </div>
            <div className="flex items-center gap-1.5 text-sm">
              <Phone className="h-3.5 w-3.5 text-muted-foreground" />
              <span>{order.customer_phone}</span>
            </div>
          </div>
        </div>

        {/* Current Status */}
        {visibleData && (
          <div className="flex items-center justify-center py-2">
            <Badge
              className={`${statusColors[getStatusKey(visibleData.status)] ?? 'bg-muted text-muted-foreground'} px-4 py-1.5 text-sm`}
            >
              {courierStatusLabel(visibleData.status)}
            </Badge>
          </div>
        )}
        {visibleData && courierCode.toLowerCase() === 'steadfast' && <dl className="grid grid-cols-2 gap-2 text-xs border-t pt-3">
          <dt className="text-muted-foreground">Pickup confirmation</dt><dd>Not provided</dd>
          <dt className="text-muted-foreground">Current hub</dt><dd>Not provided</dd>
          <dt className="text-muted-foreground">Assigned rider</dt><dd>Not provided</dd>
          <dt className="text-muted-foreground">Rider note</dt><dd>Not provided</dd>
        </dl>}

        {/* Timeline */}
        <ScrollArea className="flex-1 pr-4">
          {loading ? (
            <div className="space-y-4 py-2">
              {[1, 2, 3].map((i) => (
                <div key={i} className="flex gap-3">
                  <Skeleton className="h-8 w-8 rounded-full shrink-0" />
                  <div className="flex-1 space-y-2">
                    <Skeleton className="h-4 w-3/4" />
                    <Skeleton className="h-3 w-1/2" />
                  </div>
                </div>
              ))}
            </div>
          ) : error ? (
            <div role="alert" className="py-6 text-center space-y-3">
              <p className="text-sm text-destructive">{error}</p>
              <Button variant="outline" size="sm" onClick={() => setRetry(n => n + 1)}>Retry tracking</Button>
            </div>
          ) : visibleData ? (
            <div className="relative py-2">
              {/* Timeline line */}
              <div className="absolute left-4 top-6 bottom-6 w-0.5 bg-border" />

              <div className="space-y-4">
                {!visibleData.events.length && <p className="text-sm text-muted-foreground py-4">Tracking history not provided by courier.</p>}
                {visibleData.events.map((event, index) => {
                  const statusKey = getStatusKey(event.status);
                  const isLatest = index === 0;

                  return (
                    <div key={index} className="relative flex gap-4">
                      {/* Timeline dot */}
                      <div
                        className={`relative z-10 flex h-8 w-8 shrink-0 items-center justify-center rounded-full ${
                          isLatest
                            ? statusColors[statusKey] ?? 'bg-muted text-muted-foreground'
                            : 'bg-muted text-muted-foreground'
                        }`}
                      >
                        {statusIcons[statusKey] || <Clock className="h-4 w-4" />}
                      </div>

                      {/* Event details */}
                      <div className="flex-1 min-w-0 break-words pb-4">
                        <p
                          className={`font-medium ${
                            isLatest ? 'text-foreground' : 'text-muted-foreground'
                          }`}
                        >
                          {event.status}
                        </p>
                        <p className="text-xs text-muted-foreground mt-0.5">
                          {formatTimestamp(event.timestamp)}
                        </p>
                        {event.note && (
                          <p className="text-sm text-muted-foreground mt-1 italic">
                            "{event.note}"
                          </p>
                        )}
                      </div>
                    </div>
                  );
                })}
              </div>
            </div>
          ) : null}
        </ScrollArea>
      </DialogContent>
    </Dialog>
  );
};

export default TrackingModal;
