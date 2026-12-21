import { CheckCircle2, Clock, Package, Truck, XCircle, RotateCcw } from 'lucide-react';

const STEPS = [
  { key: 'pending', label: 'Order Placed', icon: Clock, hint: 'We received your order' },
  { key: 'confirmed', label: 'Confirmed', icon: Package, hint: 'Confirmed by our team' },
  { key: 'shipped', label: 'Shipped', icon: Truck, hint: 'Handed over to courier' },
  { key: 'delivered', label: 'Delivered', icon: CheckCircle2, hint: 'Paid on delivery' },
] as const;

interface Props {
  status: string;
  updatedAt: string;
  shippingZone?: string | null;
}

const OrderStatusTimeline = ({ status, updatedAt, shippingZone }: Props) => {
  const isCancelled = status === 'cancelled';
  const isReturned = status === 'returned';

  if (isCancelled || isReturned) {
    const Icon = isCancelled ? XCircle : RotateCcw;
    return (
      <div className="flex items-start gap-3 rounded-lg bg-muted/50 p-4">
        <Icon className={`mt-0.5 h-5 w-5 ${isCancelled ? 'text-destructive' : 'text-muted-foreground'}`} />
        <div>
          <p className="font-medium">{isCancelled ? 'Order Cancelled' : 'Order Returned'}</p>
          <p className="text-sm text-muted-foreground">
            Last updated {new Date(updatedAt).toLocaleString()}
          </p>
          <p className="mt-1 text-sm text-muted-foreground">
            Need help? Contact us and we can place the order again for you.
          </p>
        </div>
      </div>
    );
  }

  const isPartial = status === 'partial_delivered';
  const currentIndex = Math.max(
    0,
    STEPS.findIndex((s) => s.key === (isPartial ? 'shipped' : status)),
  );
  const eta =
    shippingZone === 'outside_dhaka' ? '3–5 business days' : '2–3 business days';

  return (
    <div className="rounded-lg bg-muted/50 p-4">
      <ol className="space-y-4">
        {STEPS.map((step, index) => {
          const done = index <= currentIndex;
          const isCurrent = index === currentIndex;
          const Icon = step.icon;
          return (
            <li key={step.key} className="flex gap-3">
              <div className="flex flex-col items-center">
                <span
                  className={`flex h-8 w-8 items-center justify-center rounded-full border ${
                    done
                      ? 'border-primary bg-primary text-primary-foreground'
                      : 'border-border bg-background text-muted-foreground'
                  }`}
                >
                  <Icon className="h-4 w-4" />
                </span>
                {index < STEPS.length - 1 && (
                  <span
                    className={`mt-1 w-px flex-1 ${index < currentIndex ? 'bg-primary' : 'bg-border'}`}
                  />
                )}
              </div>
              <div className="pb-1">
                <p className={`text-sm font-medium ${done ? 'text-foreground' : 'text-muted-foreground'}`}>
                  {step.label}
                </p>
                <p className="text-xs text-muted-foreground">{step.hint}</p>
                {isCurrent && (
                  <p className="mt-1 text-xs text-muted-foreground">
                    Updated {new Date(updatedAt).toLocaleString()}
                  </p>
                )}
              </div>
            </li>
          );
        })}
      </ol>
      {isPartial && (
        <p className="mt-3 border-t border-border pt-3 text-sm text-foreground">
          Courier reported a partial delivery. Our team will contact you about the rest of the order.
        </p>
      )}
      {status !== 'delivered' && !isPartial && (
        <p className="mt-3 border-t border-border pt-3 text-xs text-muted-foreground">
          Expected delivery: {eta} after confirmation. Pay cash when you receive it.
        </p>
      )}
    </div>
  );
};

export default OrderStatusTimeline;
