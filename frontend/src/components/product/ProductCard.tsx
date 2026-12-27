import { memo, useState, useCallback, useRef, useMemo } from 'react';
import { isOfferLive } from '@/lib/productOffers';
import { useFreeDelivery } from '@/hooks/useSettings';
import { useNavigate } from 'react-router-dom';
import { useQueryClient } from '@tanstack/react-query';
import { Button } from '@/components/ui/button';
import { getOptimizedImageUrl, getImageSrcSet } from '@/lib/imageUtils';
import { useLanguage } from '@/contexts/LanguageContext';
import { useCart } from '@/contexts/CartContext';
import { ProductWithDetails } from '@/types/database';
import SizeSelectionModal from './SizeSelectionModal';
import { fromPrice, hasOwnPrices, pickVariant } from '@/lib/variantOptions';
import ProductOfferBadges from './ProductOfferBadges';
import { ShoppingCart, Star, Cpu } from 'lucide-react';
import { toast } from 'sonner';
import type { ProductRating } from '@/hooks/useProductRatings';
import {
  prefetchProductDetailChunk,
  prefetchProductBySlug,
  prefetchImage,
} from '@/lib/prefetch';

interface ProductCardProps {
  product: ProductWithDetails;
  ratingData?: ProductRating;
  priority?: boolean;
  /** One full-width "Add to Cart" button only (product page "more products" grid). */
  cartOnly?: boolean;
}

const ProductCard = ({ product, ratingData, priority = false, cartOnly = true }: ProductCardProps) => {
  const freeDelivery = useFreeDelivery(product.free_shipping);
  const [showModal, setShowModal] = useState(false);
  const [modalMode, setModalMode] = useState<'buy' | 'cart'>('buy');
  const [hoveredColor, setHoveredColor] = useState<string | null>(null);
  const { t } = useLanguage();
  const { addItem, setCheckoutOpen } = useCart();
  const navigate = useNavigate();
  const queryClient = useQueryClient();

  // Prefetch product detail chunk + query + LCP image on hover / touchstart.
  // By the time the user clicks the card, the target page renders instantly.
  const prefetchedRef = useRef(false);
  const handlePrefetch = useCallback(() => {
    if (prefetchedRef.current) return;
    prefetchedRef.current = true;
    prefetchProductDetailChunk();
    prefetchProductBySlug(queryClient, product.slug);
    prefetchImage(product.images?.[0]?.image_url);
  }, [queryClient, product.slug, product.images]);

  const name = product.name_en;
  const mainImage = product.images?.[0]?.image_url;
  // Packs with their own prices show "from ৳X" and no single discount.
  const ownPrices = hasOwnPrices(product.variants || []);
  const comparePrice = product.compare_price ?? 0;
  const hasDiscount = !ownPrices && comparePrice > product.price;
  const discountPercent = hasDiscount
    ? Math.round(((comparePrice - product.price) / comparePrice) * 100)
    : 0;

  const shownPrice = ownPrices ? fromPrice(product.price, product.variants || []) : product.price;
  const totalStock = (product.variants || []).reduce((acc, v) => acc + v.stock, 0);

  // Extract unique in-stock colors with their variant image
  const MAX_SWATCHES = 5;
  const uniqueColors = useMemo(() => {
    const variants = product.variants || [];
    const inStock = variants.filter(v => v.stock > 0 && v.color_id && v.color);
    const seen = new Set<string>();
    const colors: Array<{ name: string; hex: string; imageUrl?: string | null }> = [];
    for (const v of inStock) {
      if (!v.color || seen.has(v.color.name)) continue;
      seen.add(v.color.name);
      colors.push({ name: v.color.name, hex: v.color.hex_code, imageUrl: v.image_url });
    }
    return colors;
  }, [product.variants]);
  const extraColors = Math.max(0, uniqueColors.length - MAX_SWATCHES);
  const visibleColors = uniqueColors.slice(0, MAX_SWATCHES);

  // Determine display image (hover override or default)
  const displayImage = hoveredColor
    ? (uniqueColors.find(c => c.name === hoveredColor)?.imageUrl || mainImage)
    : mainImage;

  const canSkipModal = (): { skip: boolean; color?: string; size?: string } => {
    const variants = product.variants || [];
    if (variants.length === 0) return { skip: true };
    const inStock = variants.filter(v => v.stock > 0);
    if (inStock.length === 0) return { skip: true };
    // Sizes / packs: only one thing to buy skips the dialog, otherwise the customer picks.
    if (inStock.some(v => v.size)) {
      return inStock.length === 1 ? { skip: true, color: inStock[0].color?.name, size: inStock[0].size?.name } : { skip: false };
    }
    const hasColors = inStock.some(v => v.color_id);
    if (!hasColors) return { skip: true };
    const uniqueColors = [...new Set(inStock.flatMap(v => v.color ? [v.color.name] : []))];
    if (uniqueColors.length === 1) return { skip: true, color: uniqueColors[0] };
    return { skip: false };
  };

  const directAdd = (color?: string, mode: 'buy' | 'cart' = 'buy', size?: string) => {
    const colorData = color ? product.variants?.find(v => v.color?.name === color)?.color : null;
    const own = size && ownPrices ? pickVariant(product.variants || [], size, color) : null;
    addItem({
      productId: product.id,
      productName: product.name_en,
      price: own?.price && own.price > 0 ? own.price : product.price,
      comparePrice: own?.price && own.price > 0 ? own.compare_price ?? undefined : product.compare_price,
      size,
      color,
      colorHex: colorData?.hex_code,
      quantity: 1,
      imageUrl: mainImage,
    });
    if (mode === 'buy') {
      setCheckoutOpen(true);
    } else {
      toast.success('Added to cart!');
    }
  };

  const handleAddToCart = () => {
    const { skip, color, size } = canSkipModal();
    if (skip) { directAdd(color, 'cart', size); return; }
    setModalMode('cart'); setShowModal(true);
  };

  const handleBuyNow = () => {
    const { skip, color, size } = canSkipModal();
    if (skip) { directAdd(color, 'buy', size); return; }
    setModalMode('buy'); setShowModal(true);
  };

  const handleModalSelect = (size: string, quantity: number, color?: string, price?: number, compare?: number | null) => {
    const colorData = color ? product.variants?.find(v => v.color?.name === color)?.color : null;
    addItem({
      productId: product.id,
      productName: product.name_en,
      price: price ?? product.price,
      comparePrice: price !== undefined && price !== product.price ? compare ?? undefined : product.compare_price,
      size: size === 'Default' ? undefined : size,
      color,
      colorHex: colorData?.hex_code,
      quantity,
      imageUrl: mainImage,
    });
    setShowModal(false);
    if (modalMode === 'buy') {
      setCheckoutOpen(true);
    } else {
      toast.success('Added to cart!');
    }
  };

  return (
    <>
      <div
        className="group neo-card overflow-hidden"
        onMouseEnter={handlePrefetch}
        onTouchStart={handlePrefetch}
        onFocus={handlePrefetch}
      >
        {/* Image — 3:4 portrait */}
        <div
          className="relative aspect-square overflow-hidden cursor-pointer bg-muted/20"
          onClick={() => navigate(`/product/${product.slug}`)}
        >
          {displayImage ? (
            <img
              src={getOptimizedImageUrl(displayImage, 400)}
              srcSet={getImageSrcSet(displayImage, [200, 400, 800]) || undefined}
              sizes="(max-width: 640px) 50vw, (max-width: 1024px) 33vw, 20vw"
              alt={name}
              className="w-full h-full object-cover transition-all duration-300 group-hover:scale-110"
              loading={priority ? 'eager' : 'lazy'}
              fetchPriority="auto"
              decoding="async"
              width={400}
              height={400}
            />
          ) : (
            <div className="w-full h-full flex items-center justify-center bg-gradient-to-br from-muted to-muted/60">
              <Cpu className="h-12 w-12 text-muted-foreground/15" />
            </div>
          )}

          {/* Offer badges — same design as product page, compact */}
          <ProductOfferBadges
            compact
            discountPercent={hasDiscount ? discountPercent : 0}
            freeShipping={freeDelivery}
            limitedOffer={!!hasDiscount && isOfferLive((product as { offer_ends_at?: string | null }).offer_ends_at)}
          />

          {/* Rating — top right */}
          {ratingData && ratingData.averageRating > 0 && (
            <div className="absolute top-3 right-3 flex items-center gap-1 bg-foreground/60 backdrop-blur-sm text-white text-xs font-semibold px-2 py-1 rounded-full">
              <Star className="h-3 w-3 fill-accent text-accent" />
              {ratingData.averageRating.toFixed(1)}
            </div>
          )}

          {totalStock === 0 && (
            <div className="absolute inset-0 bg-background/80 flex items-center justify-center">
              <span className="text-muted-foreground font-semibold text-sm bg-background px-4 py-2 border border-border rounded-full">
                {t('product.outOfStock')}
              </span>
            </div>
          )}
        </div>

        {/* Info section */}
        <div className="p-3 sm:p-3.5 space-y-1">
          <h3
            className="font-medium text-sm leading-snug line-clamp-2 cursor-pointer hover:text-primary transition-colors text-foreground"
            onClick={() => navigate(`/product/${product.slug}`)}
          >
            {name}
          </h3>

          <div className="flex items-baseline gap-2 flex-wrap">
            <span className="text-base font-bold text-primary">
              <span className="text-xs font-medium">{t('common.taka')}</span>{Math.round(shownPrice).toLocaleString('en-US')}
            </span>
            {hasDiscount && (
              <span className="text-xs text-muted-foreground line-through">
                {t('common.taka')}{Math.round(product.compare_price!).toLocaleString('en-US')}
              </span>
            )}
          </div>

          {/* Color swatches */}
          {visibleColors.length > 0 && (
            <div className="flex items-center gap-2 pt-1">
              {visibleColors.map((color) => {
                const isActive = hoveredColor === color.name;
                return (
                  <button
                    key={color.name}
                    type="button"
                    title={color.name}
                    onMouseEnter={() => setHoveredColor(color.name)}
                    onMouseLeave={() => setHoveredColor(null)}
                    onClick={(e) => { e.stopPropagation(); setHoveredColor(color.name); }}
                    className={`w-8 h-8 rounded-lg overflow-hidden border-2 transition-all duration-300 shrink-0 ${
                      isActive
                        ? 'border-primary ring-2 ring-primary/30 scale-125 shadow-md'
                        : 'border-border/60 hover:border-primary/50 hover:scale-110'
                    }`}
                  >
                    {color.imageUrl ? (
                      <img
                        src={getOptimizedImageUrl(color.imageUrl, 64)}
                        alt={color.name}
                        className="w-full h-full object-cover"
                        loading="lazy"
                        decoding="async"
                      />
                    ) : (
                      <span
                        className="block w-full h-full"
                        style={{ backgroundColor: color.hex || '#ccc' }}
                      />
                    )}
                  </button>
                );
              })}
              {extraColors > 0 && (
                <span className="text-[10px] text-muted-foreground font-semibold bg-muted rounded-full w-7 h-7 flex items-center justify-center">+{extraColors}</span>
              )}
            </div>
          )}

          <div className="flex gap-1.5 pt-1 overflow-hidden">
            <Button
              onClick={handleAddToCart}
              size="sm"
              variant="outline"
              className="flex-1 min-w-0 h-9 text-[13px] font-bold rounded-lg gap-1 px-2"
              disabled={totalStock === 0}
            >
              <ShoppingCart className="h-3 w-3 shrink-0" />
              <span className="truncate">Add to Cart</span>
            </Button>
            {!cartOnly && <Button
              onClick={handleBuyNow}
              size="sm"
              className="flex-1 min-w-0 h-9 text-[13px] font-bold rounded-lg px-2"
              disabled={totalStock === 0}
            >
              <span className="truncate">Buy Now</span>
            </Button>}
          </div>
        </div>
      </div>

      {showModal && <SizeSelectionModal
        open={showModal}
        onOpenChange={setShowModal}
        variants={product.variants || []}
        onSelect={handleModalSelect}
        productName={name}
        productPrice={product.price}
        productImage={mainImage}
      />}
    </>
  );
};

// Wrap in memo — ProductGrid rerenders on every parent update (hover state,
// filter changes) but a card's props are stable per product/rating. Prevents
// hundreds of unnecessary re-renders on shop pages with large grids.
export default memo(ProductCard);
