import { useState, useEffect } from 'react';
import {
  Dialog,
  DialogContent,
  DialogHeader,
  DialogTitle,
  DialogFooter,
} from '@/components/ui/dialog';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { Textarea } from '@/components/ui/textarea';
import { Separator } from '@/components/ui/separator';
import { Tag, Truck, Percent, BadgeMinus } from 'lucide-react';

interface ApplyDiscountModalProps {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  subtotal: number;
  shippingCost: number;
  currentDiscount: number;
  currentNote: string;
  onApply: (amount: number, note: string) => void;
  independentDelivery?: boolean;
}

const ApplyDiscountModal = ({
  open,
  onOpenChange,
  subtotal,
  shippingCost,
  currentDiscount,
  currentNote,
  onApply,
  independentDelivery = false,
}: ApplyDiscountModalProps) => {
  const [amount, setAmount] = useState(currentDiscount);
  const [note, setNote] = useState(currentNote);
  const [activeQuick, setActiveQuick] = useState<string | null>(null);

  const maxDiscount = independentDelivery ? subtotal : subtotal + shippingCost;
  const validAmount = Math.min(Math.max(0, amount), maxDiscount);
  const newTotal = subtotal + shippingCost - validAmount;

  useEffect(() => {
    if (open) {
      setAmount(currentDiscount);
      setNote(currentNote);
      setActiveQuick(null);
    }
  }, [open, currentDiscount, currentNote]);

  const quickOptions = [
    {
      id: 'free_delivery',
      label: `Free Delivery`,
      value: `৳${shippingCost}`,
      icon: Truck,
      action: () => { setAmount(shippingCost); setNote('Free delivery'); setActiveQuick('free_delivery'); },
    },
    {
      id: '10_percent',
      label: '10% Off',
      value: `৳${Math.round(subtotal * 0.1)}`,
      icon: Percent,
      action: () => { setAmount(Math.round(subtotal * 0.1)); setNote('10% discount'); setActiveQuick('10_percent'); },
    },
    {
      id: '50_off',
      label: '৳50 Off',
      value: '৳50',
      icon: BadgeMinus,
      action: () => { setAmount(50); setNote('৳50 discount'); setActiveQuick('50_off'); },
    },
  ].filter(option => !independentDelivery || option.id !== 'free_delivery');

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="max-w-md" onPointerDownOutside={(e) => e.preventDefault()} onInteractOutside={(e) => e.preventDefault()}>
        <DialogHeader>
          <DialogTitle className="flex items-center gap-2">
            <Tag className="h-5 w-5 text-primary" />
            Apply Discount
          </DialogTitle>
        </DialogHeader>

        <div className="space-y-4">
          {/* Quick Options */}
          <div className="space-y-2">
            <Label className="text-xs text-muted-foreground uppercase tracking-wide">Quick Options</Label>
            <div className="grid grid-cols-3 gap-2">
              {quickOptions.map((opt) => (
                <Button
                  key={opt.id}
                  variant="outline"
                  onClick={opt.action}
                  className={`h-auto flex flex-col items-center gap-1.5 p-3 rounded-lg border-2 transition-all text-center
                    ${activeQuick === opt.id
                      ? 'border-primary bg-primary/10 text-primary'
                      : 'border-border hover:border-primary/40 hover:bg-muted'
                    }`}
                >
                  <opt.icon className="h-5 w-5" />
                  <span className="text-xs font-medium leading-tight">{opt.label}</span>
                  <span className="text-[11px] text-muted-foreground">{opt.value}</span>
                </Button>
              ))}
            </div>
          </div>

          {/* Manual Amount */}
          <div className="space-y-2">
            <Label>Discount Amount (৳)</Label>
            <Input
              type="number"
              min={0}
              max={maxDiscount}
              value={amount || ''}
              onChange={(e) => {
                setAmount(Math.max(0, Number(e.target.value)));
                setActiveQuick(null);
              }}
              placeholder="0"
              className="text-lg font-semibold"
            />
            <p className="text-xs text-muted-foreground">Maximum discount: ৳{maxDiscount}</p>
            {amount > maxDiscount && (
              <p className="text-xs text-destructive">Discount will be capped at ৳{maxDiscount}</p>
            )}
          </div>

          {/* Note */}
          <div className="space-y-2">
            <Label>Note (Optional)</Label>
            <Textarea
              value={note}
              onChange={(e) => setNote(e.target.value)}
              placeholder="e.g. Loyal customer discount"
              rows={2}
              className="resize-none"
            />
          </div>

          <Separator />

          {/* Summary */}
          <div className="space-y-1.5 text-sm">
            <div className="flex justify-between">
              <span className="text-muted-foreground">Subtotal</span>
              <span>৳{subtotal}</span>
            </div>
            <div className="flex justify-between">
              <span className="text-muted-foreground">Shipping</span>
              <span>৳{shippingCost}</span>
            </div>
            {validAmount > 0 && (
              <div className="flex justify-between text-green-600 font-medium">
                <span>Discount</span>
                <span>-৳{validAmount}</span>
              </div>
            )}
            <Separator />
            <div className="flex justify-between font-semibold text-base">
              <span>New Total</span>
              <span className="text-primary">৳{newTotal}</span>
            </div>
          </div>
        </div>

        <DialogFooter className="gap-2 sm:gap-0">
          <Button variant="outline" onClick={() => onOpenChange(false)}>Cancel</Button>
          <Button onClick={() => { onApply(validAmount, note.trim()); onOpenChange(false); }}>
            Apply Discount
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
};

export default ApplyDiscountModal;
