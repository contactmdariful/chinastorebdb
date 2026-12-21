import { Truck } from 'lucide-react';
import { useShippingRates } from '@/hooks/useSettings';

interface DeliveryChargeNoteProps {
  /** Item value the delivery charge will be added to. */
  subtotal: number;
  /** `inline` for the product page, `summary` for the cart bar. */
  variant?: 'inline' | 'summary';
}

/**
 * Shows the real delivery charge from site settings BEFORE the customer starts
 * the checkout form, so the total is never a surprise at the last step.
 * Values come from the `shipping_rates` setting the admin panel edits — nothing
 * here is hardcoded marketing copy.
 */
const DeliveryChargeNote = ({ subtotal, variant = 'inline' }: DeliveryChargeNoteProps) => {
  const { data: rates } = useShippingRates();
  const inside = rates?.inside_dhaka ?? 60;
  const outside = rates?.outside_dhaka ?? 120;

  if (variant === 'summary') {
    return (
      <div className="space-y-1.5 text-sm">
        <div className="flex items-center justify-between text-muted-foreground">
          <span>Delivery charge</span>
          <span className="font-medium text-foreground">
            ৳{inside} inside Dhaka / ৳{outside} outside
          </span>
        </div>
        <div className="flex items-center justify-between">
          <span className="text-muted-foreground">Total to pay on delivery</span>
          <span className="font-semibold text-foreground">
            ৳{subtotal + inside} – ৳{subtotal + outside}
          </span>
        </div>
        <p className="text-xs text-muted-foreground">
          Exact delivery charge is applied when you pick your delivery area at checkout.
        </p>
      </div>
    );
  }

  return (
    <div className="flex items-start gap-2 rounded-xl border border-border/60 bg-muted/30 px-3 py-2.5 text-xs">
      <Truck className="mt-0.5 h-4 w-4 shrink-0 text-primary" />
      <p className="text-muted-foreground">
        Delivery charge <span className="font-semibold text-foreground">৳{inside}</span> inside Dhaka,{' '}
        <span className="font-semibold text-foreground">৳{outside}</span> outside Dhaka — pay everything on
        delivery. Total{' '}
        <span className="font-semibold text-foreground">
          ৳{subtotal + inside} – ৳{subtotal + outside}
        </span>
        .
      </p>
    </div>
  );
};

export default DeliveryChargeNote;
