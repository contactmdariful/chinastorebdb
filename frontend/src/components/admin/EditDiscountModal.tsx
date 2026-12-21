import { useState, useEffect } from 'react';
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
import { Label } from '@/components/ui/label';
import { Textarea } from '@/components/ui/textarea';
import { Loader2, Percent, Truck, Tag } from 'lucide-react';

interface EditDiscountModalProps {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  orderId: string;
  currentDiscount: number;
  currentNote: string | null;
  subtotal: number;
  shippingCost: number;
  onDiscountUpdated: () => void;
}

const EditDiscountModal = ({
  open,
  onOpenChange,
  orderId,
  currentDiscount,
  currentNote,
  subtotal,
  shippingCost,
  onDiscountUpdated,
}: EditDiscountModalProps) => {
  const [discountAmount, setDiscountAmount] = useState(currentDiscount.toString());
  const [discountNote, setDiscountNote] = useState(currentNote || '');
  const [isUpdating, setIsUpdating] = useState(false);

  const maxDiscount = subtotal + shippingCost;
  const discount = Math.min(parseFloat(discountAmount) || 0, maxDiscount);
  const newTotal = subtotal + shippingCost - discount;

  useEffect(() => {
    if (open) {
      setDiscountAmount(currentDiscount.toString());
      setDiscountNote(currentNote || '');
    }
  }, [open, currentDiscount, currentNote]);

  const handleQuickDiscount = (type: 'free_delivery' | 'percent_10' | 'fixed_50') => {
    switch (type) {
      case 'free_delivery':
        setDiscountAmount(shippingCost.toString());
        setDiscountNote('Free delivery');
        break;
      case 'percent_10':
        const tenPercent = Math.round(subtotal * 0.1);
        setDiscountAmount(tenPercent.toString());
        setDiscountNote('10% discount');
        break;
      case 'fixed_50':
        setDiscountAmount('50');
        setDiscountNote('৳50 discount');
        break;
    }
  };

  const handleApply = async () => {
    setIsUpdating(true);
    try {
      const finalDiscount = Math.min(parseFloat(discountAmount) || 0, maxDiscount);
      const newTotal = subtotal + shippingCost - finalDiscount;

      const { error } = await supabase
        .from('orders')
        .update({
          discount_amount: finalDiscount,
          discount_note: discountNote.trim() || null,
          total: newTotal,
        })
        .eq('id', orderId);

      if (error) throw error;

      onDiscountUpdated();
      onOpenChange(false);
    } catch (error) {
      console.error('Error updating discount:', error);
    } finally {
      setIsUpdating(false);
    }
  };

  const handleRemoveDiscount = async () => {
    setIsUpdating(true);
    try {
      const newTotal = subtotal + shippingCost;

      const { error } = await supabase
        .from('orders')
        .update({
          discount_amount: 0,
          discount_note: null,
          total: newTotal,
        })
        .eq('id', orderId);

      if (error) throw error;

      onDiscountUpdated();
      onOpenChange(false);
    } catch (error) {
      console.error('Error removing discount:', error);
    } finally {
      setIsUpdating(false);
    }
  };

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="max-w-md" onPointerDownOutside={(e) => e.preventDefault()} onInteractOutside={(e) => e.preventDefault()}>
        <DialogHeader>
          <DialogTitle className="flex items-center gap-2">
            <Tag className="h-5 w-5" />
            Apply Discount
          </DialogTitle>
        </DialogHeader>

        <div className="space-y-4">
          {/* Quick Options */}
          <div className="space-y-2">
            <Label>Quick Options</Label>
            <div className="flex flex-wrap gap-2">
              <Button
                type="button"
                variant="outline"
                size="sm"
                onClick={() => handleQuickDiscount('free_delivery')}
              >
                <Truck className="mr-1 h-3 w-3" />
                Free Delivery (৳{shippingCost})
              </Button>
              <Button
                type="button"
                variant="outline"
                size="sm"
                onClick={() => handleQuickDiscount('percent_10')}
              >
                <Percent className="mr-1 h-3 w-3" />
                10% Off (৳{Math.round(subtotal * 0.1)})
              </Button>
              <Button
                type="button"
                variant="outline"
                size="sm"
                onClick={() => handleQuickDiscount('fixed_50')}
              >
                ৳50 Off
              </Button>
            </div>
          </div>

          {/* Custom Amount */}
          <div className="space-y-2">
            <Label htmlFor="discount_amount">Discount Amount (৳)</Label>
            <Input
              id="discount_amount"
              type="number"
              min="0"
              max={maxDiscount}
              value={discountAmount}
              onChange={(e) => setDiscountAmount(e.target.value)}
              placeholder="0"
            />
            <p className="text-xs text-muted-foreground">
              Maximum discount: ৳{maxDiscount}
            </p>
          </div>

          {/* Note */}
          <div className="space-y-2">
            <Label htmlFor="discount_note">Note (Optional)</Label>
            <Textarea
              id="discount_note"
              value={discountNote}
              onChange={(e) => setDiscountNote(e.target.value)}
              placeholder="e.g., Free delivery for VIP customer"
              rows={2}
            />
          </div>

          {/* Summary */}
          <div className="p-3 bg-muted/50 rounded-lg space-y-1 text-sm">
            <div className="flex justify-between">
              <span className="text-muted-foreground">Subtotal</span>
              <span>৳{subtotal}</span>
            </div>
            <div className="flex justify-between">
              <span className="text-muted-foreground">Shipping</span>
              <span>৳{shippingCost}</span>
            </div>
            <div className="flex justify-between text-red-600">
              <span>Discount</span>
              <span>-৳{discount}</span>
            </div>
            <div className="flex justify-between font-semibold pt-1 border-t">
              <span>New Total</span>
              <span>৳{newTotal}</span>
            </div>
          </div>
        </div>

        <DialogFooter className="flex-col sm:flex-row gap-2">
          {currentDiscount > 0 && (
            <Button
              variant="destructive"
              onClick={handleRemoveDiscount}
              disabled={isUpdating}
              className="w-full sm:w-auto"
            >
              Remove Discount
            </Button>
          )}
          <div className="flex gap-2 w-full sm:w-auto">
            <Button variant="outline" onClick={() => onOpenChange(false)} className="flex-1">
              Cancel
            </Button>
            <Button onClick={handleApply} disabled={isUpdating} className="flex-1">
              {isUpdating && <Loader2 className="mr-2 h-4 w-4 animate-spin" />}
              Apply
            </Button>
          </div>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
};

export default EditDiscountModal;
