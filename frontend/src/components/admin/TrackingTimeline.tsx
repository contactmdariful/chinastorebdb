import { CheckCircle, Clock, Package, Truck, Home, XCircle } from 'lucide-react';
import { TIMELINE_ORDER, isCancelledOrReturned } from '@/lib/orderLifecycle';

interface TrackingEvent {
  status: string;
  timestamp: string;
  description?: string;
}

interface TrackingTimelineProps {
  events: TrackingEvent[];
  currentStatus: string;
}

const statusOrder = TIMELINE_ORDER as readonly string[];


const statusConfig: Record<string, { icon: React.ElementType; label: string; color: string }> = {
  pending: { icon: Clock, label: 'Pending', color: 'text-yellow-500' },
  confirmed: { icon: Package, label: 'Confirmed', color: 'text-blue-500' },
  shipped: { icon: Truck, label: 'Shipped', color: 'text-purple-500' },
  delivered: { icon: Home, label: 'Delivered', color: 'text-green-500' },
  cancelled: { icon: XCircle, label: 'Cancelled', color: 'text-red-500' },
  returned: { icon: XCircle, label: 'Returned', color: 'text-gray-500' },
};

const TrackingTimeline = ({ events, currentStatus }: TrackingTimelineProps) => {
  const currentIndex = statusOrder.indexOf(currentStatus);
  const isCancelled = isCancelledOrReturned(currentStatus);

  return (
    <div className="relative">
      <div className="space-y-4">
        {statusOrder.map((status, index) => {
          const config = statusConfig[status];
          const Icon = config.icon;
          const isCompleted = index <= currentIndex && !isCancelled;
          const isCurrent = index === currentIndex && !isCancelled;
          const event = events.find(e => e.status === status);

          return (
            <div key={status} className="flex gap-4">
              {/* Icon and line */}
              <div className="flex flex-col items-center">
                <div
                  className={`w-10 h-10 rounded-full flex items-center justify-center ${
                    isCompleted
                      ? 'bg-primary text-primary-foreground'
                      : 'bg-muted text-muted-foreground'
                  }`}
                >
                  {isCompleted ? (
                    <CheckCircle className="h-5 w-5" />
                  ) : (
                    <Icon className="h-5 w-5" />
                  )}
                </div>
                {index < statusOrder.length - 1 && (
                  <div
                    className={`w-0.5 h-12 ${
                      index < currentIndex ? 'bg-primary' : 'bg-muted'
                    }`}
                  />
                )}
              </div>

              {/* Content */}
              <div className={`pb-4 ${isCurrent ? 'font-medium' : ''}`}>
                <p className={isCompleted ? 'text-foreground' : 'text-muted-foreground'}>
                  {config.label}
                </p>
                {event?.timestamp && (
                  <p className="text-sm text-muted-foreground">
                    {new Date(event.timestamp).toLocaleString()}
                  </p>
                )}
                {event?.description && (
                  <p className="text-sm text-muted-foreground mt-1">
                    {event.description}
                  </p>
                )}
              </div>
            </div>
          );
        })}

        {/* Show cancelled/returned status if applicable */}
        {isCancelled && (
          <div className="flex gap-4">
            <div className="flex flex-col items-center">
              <div className="w-10 h-10 rounded-full flex items-center justify-center bg-destructive text-destructive-foreground">
                <XCircle className="h-5 w-5" />
              </div>
            </div>
            <div>
              <p className="font-medium text-destructive">
                {statusConfig[currentStatus].label}
              </p>
              {events.find(e => e.status === currentStatus)?.timestamp && (
                <p className="text-sm text-muted-foreground">
                  {new Date(events.find(e => e.status === currentStatus)!.timestamp).toLocaleString()}
                </p>
              )}
            </div>
          </div>
        )}
      </div>
    </div>
  );
};

export default TrackingTimeline;
