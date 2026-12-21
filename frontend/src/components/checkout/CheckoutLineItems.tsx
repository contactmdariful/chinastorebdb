import { lineTotal, unitPrice } from '@/lib/quantityTiers';
import { Minus, Plus, Trash2, AlertTriangle } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { useCart, CartItem } from '@/contexts/CartContext';
import { getOptimizedImageUrl } from '@/lib/imageUtils';
import { bnTaka } from '@/lib/bnNumber';

interface Props {
  compact?: boolean;
}

const CheckoutLineItems = ({ compact = false }: Props) => {
  const { items, updateQuantity, removeItem, singleQuantityMode } = useCart();

  const hasMulti = !singleQuantityMode && items.some((i) => i.quantity >= 2);

  const resetAllToOne = () => {
    items.forEach((it) => {
      if (it.quantity > 1) updateQuantity(it.productId, it.size, 1, it.color);
    });
  };

  return (
    <div className="space-y-3">
      {hasMulti && (
        <div className="flex items-start gap-2 rounded-lg border border-amber-300 bg-amber-50 dark:bg-amber-950/20 dark:border-amber-800 p-3">
          <AlertTriangle className="h-4 w-4 text-amber-600 mt-0.5 shrink-0" />
          <div className="flex-1 text-xs text-amber-900 dark:text-amber-200">
            You have multiple units of the same product. If this was a mistake, reduce the quantity before placing the order.
          </div>
          <Button
            type="button"
            size="sm"
            variant="outline"
            className="h-7 px-2 text-[11px] border-amber-400 text-amber-900 hover:bg-amber-100 dark:text-amber-200"
            onClick={resetAllToOne}
          >
            Reset all to 1
          </Button>
        </div>
      )}

      <div className="divide-y rounded-lg border bg-card">
        {items.map((item: CartItem) => {
          const key = `${item.productId}-${item.size || ''}-${item.color || ''}`;
          const subtotal = lineTotal(item);
          const disableInc = singleQuantityMode && item.quantity >= 1;
          return (
            <div key={key} className={`flex items-center gap-3 ${compact ? 'p-2.5' : 'p-3'}`}>
              {item.imageUrl ? (
                <img
                  src={getOptimizedImageUrl(item.imageUrl, 112)}
                  alt={item.productName}
                  decoding="async"
                  width={56}
                  height={56}
                  className={`${compact ? 'w-12 h-12' : 'w-14 h-14'} rounded-md object-cover border shrink-0`}
                  loading="lazy"
                />
              ) : (
                <div className={`${compact ? 'w-12 h-12' : 'w-14 h-14'} rounded-md bg-muted flex items-center justify-center shrink-0 text-lg`}>📦</div>
              )}
              <div className="flex-1 min-w-0">
                <div className="font-medium text-sm line-clamp-1">{item.productName}</div>
                <div className="text-xs text-muted-foreground flex items-center gap-1.5 flex-wrap">
                  {item.color && <span>{item.color}</span>}
                  {item.size && <span>· {item.size}</span>}
                  <span>· ৳{unitPrice(item.price, item.tiers, item.quantity)}</span>
                </div>
                <div className="mt-1.5 flex items-center gap-1.5">
                  <Button
                    type="button"
                    variant="outline"
                    size="icon"
                    className="h-7 w-7 rounded-md"
                    onClick={() => updateQuantity(item.productId, item.size, item.quantity - 1, item.color)}
                    aria-label="Decrease quantity"
                  >
                    <Minus className="h-3.5 w-3.5" />
                  </Button>
                  <span className="min-w-7 text-center text-sm font-semibold tabular-nums">{item.quantity}</span>
                  <Button
                    type="button"
                    variant="outline"
                    size="icon"
                    className="h-7 w-7 rounded-md"
                    disabled={disableInc}
                    onClick={() => updateQuantity(item.productId, item.size, item.quantity + 1, item.color)}
                    aria-label="Increase quantity"
                  >
                    <Plus className="h-3.5 w-3.5" />
                  </Button>
                  <Button
                    type="button"
                    variant="ghost"
                    size="icon"
                    className="h-7 w-7 rounded-md text-destructive hover:text-destructive ml-1"
                    onClick={() => removeItem(item.productId, item.size, item.color)}
                    aria-label="Remove"
                  >
                    <Trash2 className="h-3.5 w-3.5" />
                  </Button>
                </div>
              </div>
              <div className="shrink-0 text-right">
                <div className="text-sm font-bold">{bnTaka(subtotal)}</div>
                {item.comparePrice && item.comparePrice > unitPrice(item.price, item.tiers, item.quantity) && (
                  <div className="text-xs text-muted-foreground line-through">{bnTaka(item.comparePrice * item.quantity)}</div>
                )}
              </div>
            </div>
          );
        })}
      </div>
    </div>
  );
};

export default CheckoutLineItems;
