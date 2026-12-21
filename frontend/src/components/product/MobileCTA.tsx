import { useEffect, useState, type RefObject } from 'react';
import { Button } from '@/components/ui/button';
import { useCart } from '@/contexts/CartContext';
import { Loader2, Truck } from 'lucide-react';
import { createPortal } from 'react-dom';
import { bnTaka } from '@/lib/bnNumber';
import { trackOrderButton } from '@/lib/clarityEvents';
import { getOptimizedImageUrl } from '@/lib/imageUtils';

interface MobileCTAProps {
  price: number;
  comparePrice?: number | null;
  savings?: number;
  freeShipping?: boolean;
  onBuyNow: () => void;
  /** Kept for callers; the bar has one action only (order). */
  onAddToCart?: () => void;
  disabled?: boolean;
  isAdding?: boolean;
  /** The page's main order button: on desktop the box shows once it has scrolled out of view above. */
  watchRef?: RefObject<HTMLElement>;
  name?: string;
  imageUrl?: string;
}

function useScrolledPast(ref?: RefObject<HTMLElement>) {
  const [past, setPast] = useState(false);
  useEffect(() => {
    const el = ref?.current;
    if (!el || typeof IntersectionObserver === 'undefined') { setPast(true); return; }
    const io = new IntersectionObserver(([e]) => {
      setPast(!e.isIntersecting && e.boundingClientRect.bottom < 0);
    });
    io.observe(el);
    return () => io.disconnect();
  }, [ref]);
  return past;
}

/**
 * Order bar (owner, Dec 2026):
 * - phones/tablets: always visible at the bottom of the screen (the product page has no bottom navigation menu there);
 * - desktop: a floating box centred near the bottom, shown once the main order button has scrolled away.
 * One action only: "এখনই অর্ডার করুন".
 */
const MobileCTA = ({ price, comparePrice, freeShipping, onBuyNow, disabled, isAdding, watchRef, name, imageUrl }: MobileCTAProps) => {
  const { isCheckoutOpen } = useCart();
  const past = useScrolledPast(watchRef);
  const hasDiscount = comparePrice && comparePrice > price;

  if (isCheckoutOpen || typeof document === 'undefined') return null;

  const cta = (
    <div data-product-sticky-bar data-desktop-visible={past ? 'true' : 'false'}
      className={`product-sticky-bar fixed inset-x-3 z-40 bottom-2 rounded-2xl border border-border/70 bg-background shadow-[0_8px_28px_rgba(15,23,42,0.14)] lg:inset-x-0 lg:bottom-5 lg:rounded-none lg:border-0 lg:bg-transparent lg:shadow-none lg:backdrop-blur-none lg:transition-all lg:duration-300 ${past ? '' : 'lg:pointer-events-none lg:translate-y-6 lg:opacity-0'}`}>
      <div className="mx-auto flex max-w-4xl items-center gap-3 px-2.5 py-2 lg:rounded-2xl lg:border lg:border-border lg:bg-background lg:px-4 lg:py-3 lg:shadow-[0_8px_32px_rgba(15,23,42,0.16)]">
        {imageUrl && (
          <img src={getOptimizedImageUrl(imageUrl, 120)} alt="" width={56} height={56} loading="lazy" decoding="async"
            className="h-11 w-11 shrink-0 rounded-lg border border-border object-cover max-[359px]:hidden lg:h-14 lg:w-14" />
        )}
        <div className="min-w-0 flex-1 leading-tight">
          {name && <p className="hidden font-bangla text-[15px] font-semibold leading-snug text-foreground lg:block"><span className="line-clamp-2">{name}</span></p>}
          {/* Phones: price on top, the regular price under it — never side by side, so nothing runs under the button. */}
          <div className="flex flex-col lg:hidden">
            {freeShipping && (
              <span className="mb-1 inline-flex w-fit items-center gap-1 rounded bg-sky-600 px-1.5 py-0.5 font-bangla text-[11px] font-bold leading-none text-white" data-testid="free-delivery-note-bar">
                <Truck className="h-3 w-3 shrink-0" aria-hidden="true" />ফ্রি ডেলিভারি
              </span>
            )}
            <span className="whitespace-nowrap text-xl font-bold leading-none text-primary">{bnTaka(price)}</span>
            {hasDiscount && <span className="mt-1 whitespace-nowrap text-[13px] font-medium leading-none text-muted-foreground line-through">{bnTaka(comparePrice!)}</span>}
          </div>
        </div>
        <div className="hidden shrink-0 items-baseline gap-2 whitespace-nowrap lg:flex">
          <span className="text-2xl font-bold text-primary">{bnTaka(price)}</span>
          {hasDiscount && <span className="text-sm text-muted-foreground line-through">{bnTaka(comparePrice!)}</span>}
        </div>
        <Button
          className="h-12 min-w-0 shrink rounded-lg px-4 font-bangla text-base font-bold shadow-md shadow-primary/25 min-[400px]:px-6 min-[400px]:text-[17px] lg:shrink-0 lg:px-10 lg:text-lg"
          onClick={() => { trackOrderButton('sticky_bar'); onBuyNow(); }}
          data-order-source="sticky_bar"
          disabled={disabled || isAdding}
        >
          {isAdding ? <Loader2 className="h-4 w-4 animate-spin" /> : 'এখনই অর্ডার করুন'}
        </Button>
      </div>
    </div>
  );

  return createPortal(cta, document.body);
};

export default MobileCTA;
