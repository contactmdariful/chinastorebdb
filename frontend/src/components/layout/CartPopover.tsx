import { lazy, Suspense, useState } from 'react';
import { ShoppingCart } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { useCart } from '@/contexts/CartContext';

// The cart panel (Radix Popover + floating-ui, ~20 KB) loads on the first tap or hover of the cart
// button, not with every page: the first screen of an ad landing page does not need it.
const loadPanel = () => import('./CartPopoverPanel');
const CartPopoverPanel = lazy(loadPanel);

const CartPopover = () => {
  const { getItemCount } = useCart();
  const [wanted, setWanted] = useState<false | 'warm' | 'open'>(false);
  const itemCount = getItemCount();

  const button = (
    <Button variant="ghost" size="icon" className="relative h-10 w-10 rounded-xl bg-muted/70 hover:bg-muted lg:bg-background lg:h-[2.9em] lg:w-[2.9em] lg:rounded-[0.9em] lg:border lg:border-border/70 lg:bg-background lg:shadow-sm lg:hover:border-primary/50 lg:hover:text-primary lg:text-[length:var(--hb)] lg:[&_svg]:size-[1.45em]" aria-label="Cart"
      onPointerEnter={() => { void loadPanel(); if (!wanted) setWanted('warm'); }}
      onClick={() => setWanted('open')}>
      <ShoppingCart className="h-5 w-5 lg:h-[1.45em] lg:w-[1.45em]" />
      <span className={`absolute -top-1 -right-1 lg:-top-[0.6em] lg:-right-[0.6em] h-5 w-5 lg:h-[1.55em] lg:w-[1.55em] rounded-full bg-primary text-xs lg:text-[0.8em] text-primary-foreground items-center justify-center font-semibold ${itemCount > 0 ? 'flex' : 'hidden lg:flex'}`}>
          {itemCount > 99 ? '99+' : itemCount}
        </span>
    </Button>
  );

  if (!wanted) return button;
  return (
    <Suspense fallback={button}>
      <CartPopoverPanel defaultOpen={wanted === 'open'} />
    </Suspense>
  );
};

export default CartPopover;
