import { ShoppingBag, Trash2, ShoppingCart, Plus, Minus, Cpu } from 'lucide-react';
import { Link } from 'react-router-dom';
import { Button } from '@/components/ui/button';
import {
  Popover,
  PopoverContent,
  PopoverTrigger,
} from '@/components/ui/popover';
import { lineTotal } from '@/lib/quantityTiers';
import { useCart } from '@/contexts/CartContext';
import { getOptimizedImageUrl } from '@/lib/imageUtils';

const CartPopoverPanel = ({ defaultOpen = false }: { defaultOpen?: boolean }) => {
  const { items, removeItem, updateQuantity, getCartTotal, getItemCount, clearCart, setCheckoutOpen } = useCart();

  const itemCount = getItemCount();
  const cartTotal = getCartTotal();

  return (
    <Popover defaultOpen={defaultOpen}>
      <PopoverTrigger asChild>
        <Button variant="ghost" size="icon" className="relative lg:h-[2.9em] lg:w-[2.9em] lg:rounded-[0.9em] lg:border lg:border-border/70 lg:bg-background lg:shadow-sm lg:hover:border-primary/50 lg:hover:text-primary lg:text-[length:var(--hb)] lg:[&_svg]:size-[1.45em]" aria-label="Cart">
          <ShoppingCart className="h-5 w-5 lg:h-[1.45em] lg:w-[1.45em]" />
          <span className={`absolute -top-1 -right-1 lg:-top-[0.6em] lg:-right-[0.6em] h-5 w-5 lg:h-[1.55em] lg:w-[1.55em] rounded-full bg-primary text-xs lg:text-[0.8em] text-primary-foreground items-center justify-center font-semibold ${itemCount > 0 ? 'flex' : 'hidden lg:flex'}`}>
              {itemCount > 99 ? '99+' : itemCount}
            </span>
        </Button>
      </PopoverTrigger>
      <PopoverContent data-cart-panel align="end" className="w-80 sm:w-96 p-0">
        <div className="p-4 border-b flex items-center justify-between">
          <h3 className="font-semibold flex items-center gap-2">
            <ShoppingCart className="h-4 w-4" />
            Your Cart
            {itemCount > 0 && (
              <span className="text-muted-foreground text-sm font-normal">
                ({itemCount} items)
              </span>
            )}
          </h3>
          {items.length > 0 && (
            <Button 
              variant="ghost" 
              size="sm" 
              className="text-xs text-muted-foreground hover:text-destructive"
              onClick={clearCart}
            >
              Clear All
            </Button>
          )}
        </div>

        {items.length > 0 ? (
          <>
            <div className="max-h-72 overflow-y-auto overscroll-contain">
              <div className="p-4 space-y-4">
                {items.map((item) => (
                  <div key={`${item.productId}-${item.size}-${item.color || 'no-color'}`} className="flex gap-3">
                    {item.imageUrl ? (
                      <img
                        src={getOptimizedImageUrl(item.imageUrl, 128)}
                        alt={item.productName}
                        className="w-16 h-16 object-cover rounded-md border shrink-0"
                        loading="lazy"
                        decoding="async"
                        width={64}
                        height={64}
                      />
                    ) : (
                      <div className="w-16 h-16 bg-muted rounded-md border flex items-center justify-center shrink-0">
                        <Cpu className="h-6 w-6 text-muted-foreground/40" />
                      </div>
                    )}
                    
                    <div className="flex-1 min-w-0 space-y-1">
                      <h4 className="font-medium text-sm line-clamp-1">{item.productName}</h4>
                      <div className="flex items-center gap-2 text-xs text-muted-foreground">
                        <span>Variant: {item.size}</span>
                        {item.color && (
                          <span className="flex items-center gap-1">
                            <span
                              className="w-3 h-3 rounded-full border"
                              style={{ backgroundColor: item.colorHex || '#ccc' }}
                            />
                            {item.color}
                          </span>
                        )}
                      </div>
                      
                      <div className="flex items-center gap-2">
                        <div className="flex items-center border rounded">
                          <Button variant="ghost" size="icon" className="h-6 w-6"
                            onClick={() => updateQuantity(item.productId, item.size, item.quantity - 1, item.color)}>
                            <Minus className="h-3 w-3" />
                          </Button>
                          <span className="w-6 text-center text-xs font-medium">{item.quantity}</span>
                          <Button variant="ghost" size="icon" className="h-6 w-6"
                            onClick={() => updateQuantity(item.productId, item.size, item.quantity + 1, item.color)}>
                            <Plus className="h-3 w-3" />
                          </Button>
                        </div>
                        <span className="text-sm font-semibold text-primary">
                          ৳{lineTotal(item)}
                        </span>
                      </div>
                    </div>

                    <Button
                      variant="ghost"
                      size="icon"
                      className="h-8 w-8 text-destructive hover:text-destructive hover:bg-destructive/10 shrink-0"
                      onClick={() => removeItem(item.productId, item.size, item.color)}
                    >
                      <Trash2 className="h-4 w-4" />
                    </Button>
                  </div>
                ))}
              </div>
            </div>

            <div className="p-4 border-t bg-muted/30">
              <div className="flex justify-between items-center mb-3">
                <span className="text-sm text-muted-foreground">Subtotal</span>
                <span className="font-bold text-lg">৳{cartTotal}</span>
              </div>
              <Link to="/cart" className="block mb-2">
                <Button variant="outline" className="w-full">View Cart</Button>
              </Link>
              <Button className="w-full" onClick={() => setCheckoutOpen(true)}>
                Checkout
              </Button>
            </div>
          </>
        ) : (
          <div className="p-8 text-center">
            <ShoppingBag className="h-12 w-12 mx-auto text-muted-foreground/50 mb-3" />
            <p className="text-muted-foreground">Your cart is empty</p>
            <Link to="/shop">
              <Button variant="outline" size="sm" className="mt-4">Start Shopping</Button>
            </Link>
          </div>
        )}
      </PopoverContent>
    </Popover>
  );
};

export default CartPopoverPanel;
