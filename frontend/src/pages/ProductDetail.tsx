import { useState, useMemo, useEffect, useRef, Suspense } from 'react';
import { lazyWithRetry } from '@/lib/lazyWithRetry';
import { useParams, useNavigate, useLocation } from 'react-router-dom';
import Layout from '@/components/layout/Layout';
import { Button } from '@/components/ui/button';
import { useLanguage } from '@/contexts/LanguageContext';
import { useCart } from '@/contexts/CartContext';
import { useProduct } from '@/hooks/useProducts';
import { useFooterSettings } from '@/hooks/useFooterSettings';
import { useActiveColors } from '@/hooks/useColors';
import { fromPrice, hasOwnPrices, pickVariant, sizeOptions, variantComparePrice, variantPrice } from '@/lib/variantOptions';
import { useProductRating } from '@/hooks/useProductRating';
import { Skeleton } from '@/components/ui/skeleton';
import { Minus, Plus, ShoppingCart, Loader2 } from 'lucide-react';
import StarRating from '@/components/product/StarRating';
import ProductGallery from '@/components/product/ProductGallery';
import MobileCTA from '@/components/product/MobileCTA';
import { OfferBlock, QuantityOffer, ShortDescription } from '@/components/product/PurchasePanel';
import { useFreeDelivery } from '@/hooks/useSettings';
import CrossSellSection from '@/components/product/CrossSellSection';
import ProductInfoAccordion from '@/components/product/ProductInfoAccordion';
import { trackOrderButton } from '@/lib/clarityEvents';
import SEOHead from '@/components/common/SEOHead';
import BreadcrumbSchema, { BreadcrumbItem } from '@/components/common/BreadcrumbSchema';
import { getPublicOrigin } from '@/lib/utils';
import LazyMount from '@/components/common/LazyMount';
import { productOffers } from '@/lib/productOffers';

import { toast } from 'sonner';
import { trackMetaEventOnce, claimEarlyProductView } from '@/lib/metaPixel';
import { trackAd } from '@/lib/trackingHub';
import { getOptimizedImageUrl } from '@/lib/imageUtils';
import {
  AlertDialog,
  AlertDialogAction,
  AlertDialogCancel,
  AlertDialogContent,
  AlertDialogDescription,
  AlertDialogFooter,
  AlertDialogHeader,
  AlertDialogTitle,
} from '@/components/ui/alert-dialog';

const RelatedProducts = lazyWithRetry(() => import('@/components/product/RelatedProducts'));

const ProductDetail = () => {
  const location = useLocation();
  const { slug } = useParams<{ slug: string }>();
  const navigate = useNavigate();
  const { t } = useLanguage();
  const { addItem, setCheckoutOpen, items: cartItems, singleQuantityMode } = useCart();
  const { data: product, isLoading } = useProduct(slug || '');
  const variants = product?.variants ?? [];
  const { data: globalColors = [] } = useActiveColors();
  const { data: ratingData } = useProductRating(product?.id || '');
  const { data: footerSettings } = useFooterSettings();

  const [selectedColor, setSelectedColor] = useState<string | null>(null);
  const [selectedSize, setSelectedSize] = useState<string | null>(null);
  const [quantity, setQuantity] = useState(1);
  const mainOrderRef = useRef<HTMLDivElement>(null);
  const [infoOpen, setInfoOpen] = useState('details');
  const specifications = useMemo(() => [...(product?.specifications ?? [])].sort((a, b) => a.sort_order - b.sort_order), [product?.specifications]);
  const [isAdding, setIsAdding] = useState(false);
  const [duplicatePrompt, setDuplicatePrompt] = useState<{ existingQty: number; mode: 'cart' | 'buy' } | null>(null);

  const name = product?.name_en || '';
  const productImages = product?.images || [];
  const productCategories = product?.categories || [];
  const categoryIds = productCategories.map(c => c.id);
  
  const freeDelivery = useFreeDelivery(product?.free_shipping);
  const hasVariants = variants.length > 0;

  // Sizes / packs (1 kg, 500 g, 42 ...): each may carry its own price and stock.
  const sizeChoices = useMemo(() => sizeOptions(variants, selectedColor), [variants, selectedColor]);
  const hasSizes = sizeChoices.length > 0;
  const selectedVariant = useMemo(
    () => (hasSizes && !selectedSize ? null : pickVariant(variants, selectedSize, selectedColor)),
    [variants, hasSizes, selectedSize, selectedColor],
  );
  const ownPrice = !!selectedVariant && selectedVariant.price != null && selectedVariant.price > 0;
  const basePrice = product?.price ?? 0;
  // Before a pack is picked, show the lowest price that can be bought.
  const activePrice = selectedVariant ? variantPrice(basePrice, selectedVariant) : hasOwnPrices(variants) ? fromPrice(basePrice, variants) : basePrice;
  const activeCompare = selectedVariant ? variantComparePrice(product?.compare_price, selectedVariant) : hasOwnPrices(variants) ? null : product?.compare_price ?? null;
  const offers = productOffers(activePrice, activeCompare, freeDelivery, product?.offer_ends_at);
  const hasDiscount = offers.savings > 0;
  const discountPercent = offers.discountPercent;

  const availableColors = useMemo(() => {
    if (hasVariants) {
      const colorNames = [...new Set(variants.flatMap(v => v.color ? [v.color.name] : []))];
      return globalColors.filter(c => colorNames.includes(c.name));
    }
    return [];
  }, [hasVariants, variants, globalColors]);

  // Get variant image for a color
  const getVariantImage = (colorName: string): string | null => {
    const variant = variants.find(v => v.color?.name === colorName && v.image_url);
    return variant?.image_url || null;
  };

  const selectedVariantImage = selectedColor ? getVariantImage(selectedColor) : null;

  const hasColors = availableColors.length > 0;

  const getColorStock = (colorName: string): number => {
    if (hasVariants) {
      return variants
        .filter(v => v.color?.name === colorName && (!selectedSize || !v.size || v.size.name === selectedSize))
        .reduce((sum, v) => sum + v.stock, 0);
    }
    return 0;
  };

  const MAX_ORDER_QTY = 10;

  const totalStock = variants.reduce((sum, v) => sum + v.stock, 0);

  const selectedStock = hasSizes
    ? variants
        .filter(v => (!selectedColor || !v.color || v.color.name === selectedColor) && (!selectedSize || !v.size || v.size.name === selectedSize))
        .reduce((sum, v) => sum + v.stock, 0)
    : selectedColor
      ? getColorStock(selectedColor)
      : totalStock;

  const selectedColorData = selectedColor 
    ? globalColors.find(c => c.name === selectedColor) : null;

  // Exactly once per product view: a direct landing was already sent by the HTML snippet (same event for
  // browser and server); every later view, including SPA navigation back to this product, is sent here.
  useEffect(() => {
    if (product && !claimEarlyProductView(product.id)) {
      void trackMetaEventOnce('ViewContent', {
        content_ids: [product.id],
        content_name: product.name_en,
        content_type: 'product',
        value: product.price,
        currency: 'BDT',
        content_category: productCategories.length > 0 ? productCategories[0].name_en : undefined,
      });
    }
    if (product) trackAd('view_item', { value: product.price, items: [{ id: product.id, name: product.name_en, price: product.price }] });
  }, [product?.id, location.key]);

  if (isLoading) {
    return (
      <Layout>
        <div className="container mx-auto px-4 sm:px-6 lg:px-8 py-8">
          <Skeleton className="h-4 w-48 mb-6" />
          <div className="grid grid-cols-1 lg:grid-cols-2 gap-8">
            <Skeleton className="aspect-square rounded-2xl" />
            <div className="space-y-4">
              <Skeleton className="h-8 w-3/4" />
              <Skeleton className="h-6 w-1/4" />
              <Skeleton className="h-24 w-full" />
              <Skeleton className="h-12 w-full" />
            </div>
          </div>
        </div>
      </Layout>
    );
  }

  if (!product) {
    return (
      <Layout>
        <div className="container mx-auto px-4 sm:px-6 lg:px-8 py-16 text-center">
          <h1 className="text-2xl font-bold mb-4">Product not found</h1>
          <Button onClick={() => navigate('/shop')}>Back to Shop</Button>
        </div>
      </Layout>
    );
  }

  const canBuy = totalStock > 0 && (!hasColors || !!selectedColor) && (!hasSizes || !!selectedSize);

  const findExistingInCart = () => {
    if (!product) return null;
    return cartItems.find(
      (i) => i.productId === product.id && (i.color || undefined) === (selectedColor || undefined) && (i.size || undefined) === (selectedSize || undefined)
    ) || null;
  };

  const performAdd = () => {
    if (!product) return;
    addItem({
      productId: product.id, productName: product.name_en, price: activePrice, comparePrice: activeCompare ?? undefined,
      size: selectedSize || undefined,
      color: selectedColor || undefined, colorHex: selectedColorData?.hex_code,
      quantity, imageUrl: productImages[0]?.image_url,
      // "Buy more" tiers are product prices: a pack with its own price does not use them.
      tiers: ownPrice ? [] : product.quantity_tiers || [],
    });
  };

  const lockClick = () => {
    setIsAdding(true);
    // Adding to cart is a purely local state update — it is already done by the
    // time this runs. The lock only exists to swallow a double tap, so it is
    // short enough to feel instant instead of showing a fake 800ms spinner.
    setTimeout(() => setIsAdding(false), 250);
  };

  const handleBuyNow = () => {
    if (isAdding) return;
    if (hasColors && !selectedColor) { toast.error('Please select a color'); return; }
    if (hasSizes && !selectedSize) { toast.error('Please select a size'); return; }
    const existing = findExistingInCart();
    // Already in the cart and no larger quantity chosen: straight to the order form (a tap on the offer,
    // price or order bar must always open it, even the second time).
    if (existing && quantity <= existing.quantity) {
      setCheckoutOpen(true);
      return;
    }
    if (existing && !singleQuantityMode) {
      setDuplicatePrompt({ existingQty: existing.quantity, mode: 'buy' });
      return;
    }
    if (existing && singleQuantityMode) {
      toast.info('Only 1 quantity allowed per order');
      setCheckoutOpen(true);
      return;
    }
    lockClick();
    performAdd();
    setCheckoutOpen(true);
  };

  const handleAddToCart = () => {
    if (isAdding) return;
    if (hasColors && !selectedColor) { toast.error('Please select a color'); return; }
    if (hasSizes && !selectedSize) { toast.error('Please select a size'); return; }
    const existing = findExistingInCart();
    if (existing && !singleQuantityMode) {
      setDuplicatePrompt({ existingQty: existing.quantity, mode: 'cart' });
      return;
    }
    if (existing && singleQuantityMode) {
      toast.info('Only 1 quantity allowed per order');
      return;
    }
    lockClick();
    performAdd();
    toast.success('Added to cart!');
  };


  const primaryCategory = productCategories.find(c => c.type === 'gender')
    || productCategories.find(c => c.type === 'product_type')
    || productCategories[0];

  const breadcrumbItems: BreadcrumbItem[] = product ? [
    { name: 'Home', path: '/' },
    { name: 'Shop', path: '/shop' },
    ...(primaryCategory ? [{ name: primaryCategory.name_en, path: `/category/${primaryCategory.slug}` }] : []),
    { name: product.name_en, path: `/product/${product.slug}` },
  ] : [];

  const productJsonLd = product ? {
    '@context': 'https://schema.org',
    '@type': 'Product',
    name: product.name_en,
    description: (product.description_html || product.description_en || product.name_en).replace(/<[^>]+>/g, ' ').replace(/\s+/g, ' ').trim().slice(0, 500),
    ...(productImages[0] && { image: productImages.map(i => i.image_url) }),
    ...(product.sku && { sku: product.sku }),
    brand: product.brand?.slug
      ? {
          '@type': 'Brand',
          '@id': `${getPublicOrigin()}/brand/${product.brand.slug}#brand`,
          name: product.brand.name,
          url: `${getPublicOrigin()}/brand/${product.brand.slug}`,
        }
      : { '@type': 'Brand', name: product.brand?.name || 'Zabely' },
    url: `${getPublicOrigin()}/product/${product.slug}`,
    offers: {
      '@type': 'Offer',
      price: product.price,
      priceCurrency: 'BDT',
      itemCondition: 'https://schema.org/NewCondition',
      availability: totalStock > 0 ? 'https://schema.org/InStock' : 'https://schema.org/OutOfStock',
      url: `${getPublicOrigin()}/product/${product.slug}`,
    },
    ...(ratingData && ratingData.reviewCount > 0 && {
      aggregateRating: { '@type': 'AggregateRating', ratingValue: ratingData.averageRating, reviewCount: ratingData.reviewCount },
    }),
  } : undefined;

  return (
    <Layout hideMobileNav reserveBottomBar>
      {product && (
        <>
          <SEOHead
            title={product.name_en}
            description={(product.description_html || product.description_en || product.name_en).replace(/<[^>]+>/g, ' ').replace(/\s+/g, ' ').trim()}
            canonicalPath={`/product/${product.slug}`}
            ogImage={productImages[0]?.image_url}
            ogType="product"
            jsonLd={productJsonLd}
          />
          <BreadcrumbSchema items={breadcrumbItems} />
        </>
      )}


      <div className="container mx-auto px-4 pt-2 pb-20 sm:px-6 md:pt-10 lg:px-8 lg:pb-28">
        <div className="grid grid-cols-1 gap-3 lg:grid-cols-2 lg:gap-14">
          <div className="min-w-0 lg:col-start-1 lg:row-start-1">
          <ProductGallery
            images={productImages}
            videoUrl={product.video_url}
            productName={name}
            discountPercent={discountPercent}
            freeShipping={offers.freeShipping}
            limitedOffer={offers.limitedOffer}
            selectedVariantImage={selectedVariantImage}
            onOfferClick={handleBuyNow}
            soldOut={totalStock <= 0}
          />
          </div>

          <div className="min-w-0 space-y-3 lg:col-start-2 lg:row-start-1 lg:space-y-6">
            {/* The product name exactly as written in Admin → Products. */}
            <div>
              <h1 className="font-bangla text-xl font-semibold leading-snug tracking-normal text-foreground break-words md:text-[28px] md:leading-tight">{name}</h1>
              {ratingData && ratingData.reviewCount > 0 && (
                <div className="mt-2 hidden flex-wrap items-center gap-2 md:flex">
                  <a href="#product-info" onClick={() => setInfoOpen('reviews')} className="flex items-center gap-1.5">
                    <StarRating rating={ratingData.averageRating} size="sm" />
                    <span className="text-sm text-muted-foreground">({ratingData.reviewCount})</span>
                  </a>
                </div>
              )}
            </div>

            <OfferBlock price={activePrice} comparePrice={activeCompare} discountPercent={offers.discountPercent}
              savings={offers.savings} offerEndsAt={offers.limitedOffer ? product.offer_ends_at : null} freeShipping={freeDelivery}
              onOrder={canBuy ? handleBuyNow : undefined} />



            {product.short_description && <ShortDescription text={product.short_description} />}

            <div className="space-y-4">
            {/* Color Selection */}
            {hasColors && (
              <div className="space-y-3">
                <h2 className="font-bangla text-[15px] font-semibold text-foreground">রং বাছুন</h2>
                <div className="flex flex-wrap gap-3">
                  {availableColors.map((color) => {
                    const stock = getColorStock(color.name);
                    const isAvailable = stock > 0;
                    const isSelected = selectedColor === color.name;
                    const variantImg = getVariantImage(color.name);

                    return (
                      <button
                        key={color.id}
                        disabled={!isAvailable}
                        onClick={() => { setSelectedColor(color.name); setQuantity(1); }}
                        className={`relative flex flex-col items-center gap-1.5 transition-all duration-300 ${
                          !isAvailable ? 'opacity-40 cursor-not-allowed' : 'cursor-pointer hover:scale-105'
                        }`}
                      >
                        <div className={`w-16 h-16 md:w-20 md:h-20 rounded-xl overflow-hidden border-2 transition-all duration-300 ${
                          isSelected
                            ? 'border-primary ring-2 ring-primary/40 scale-110 shadow-lg'
                            : 'border-border hover:border-primary/40 hover:shadow-md'
                        }`}>
                          {variantImg ? (
                            <img
                              src={getOptimizedImageUrl(variantImg, 160)}
                              alt={color.name}
                              className="w-full h-full object-cover"
                              loading="lazy"
                              decoding="async"
                              width={80}
                              height={80}
                            />
                          ) : (
                            <div
                              className="w-full h-full flex items-center justify-center"
                              style={{ backgroundColor: color.hex_code }}
                            />
                          )}
                        </div>
                        <span className={`text-xs transition-all duration-300 ${isSelected ? 'text-primary font-bold' : 'text-muted-foreground font-medium'}`}>
                          {color.name}
                        </span>
                      </button>
                    );
                  })}
                </div>
              </div>
            )}

            {/* Size / pack selection (each may have its own price and stock) */}
            {hasSizes && (
              <div className="space-y-3">
                <h2 className="font-bangla text-[15px] font-semibold text-foreground">সাইজ / প্যাক বাছুন</h2>
                <div className="flex flex-wrap gap-2.5" role="radiogroup" aria-label="Size or pack">
                  {sizeChoices.map((sz) => {
                    const isSelected = selectedSize === sz.name;
                    const inStock = sz.stock > 0;
                    return (
                      <button
                        key={sz.name}
                        type="button"
                        role="radio"
                        aria-checked={isSelected}
                        disabled={!inStock}
                        onClick={() => { setSelectedSize(sz.name); setQuantity(1); }}
                        className={`min-h-11 rounded-lg border-2 px-4 py-2 text-left transition-colors touch-manipulation disabled:cursor-not-allowed disabled:opacity-40 ${isSelected ? 'border-primary bg-primary/5' : 'border-border bg-card hover:border-primary/50'}`}
                      >
                        <span className={`block text-sm font-semibold ${inStock ? 'text-foreground' : 'text-muted-foreground line-through'}`}>{sz.name}</span>
                        {sz.price != null && <span className="block text-xs text-muted-foreground">৳{sz.price}</span>}
                        {!inStock && <span className="block text-[11px] text-muted-foreground">স্টক নেই</span>}
                      </button>
                    );
                  })}
                </div>
              </div>
            )}

            {/* Buy box: quantity + add to cart side by side, then the big order button (gently nudges). */}
            <div className="space-y-3">
              <div className="flex gap-3">
                <div className="flex h-12 shrink-0 items-center rounded-lg border border-border bg-card">
                  <button type="button" aria-label="Decrease quantity" className="flex h-12 w-11 items-center justify-center text-foreground disabled:opacity-30 touch-manipulation"
                    onClick={() => setQuantity(Math.max(1, quantity - 1))} disabled={!canBuy || quantity <= 1}>
                    <Minus className="h-4 w-4" />
                  </button>
                  <span className="w-9 text-center text-base font-semibold tabular-nums text-foreground" aria-live="polite">{quantity}</span>
                  <button type="button" aria-label="Increase quantity" className="flex h-12 w-11 items-center justify-center text-foreground disabled:opacity-30 touch-manipulation"
                    onClick={() => setQuantity(Math.min(selectedStock, quantity + 1))} disabled={!canBuy || quantity >= selectedStock}>
                    <Plus className="h-4 w-4" />
                  </button>
                </div>
                <Button
                  variant="outline"
                  className="h-12 flex-1 rounded-lg border-2 border-primary font-bangla text-base font-bold text-primary hover:bg-primary/5 hover:text-primary"
                  disabled={!canBuy || isAdding}
                  onClick={handleAddToCart}
                >
                  <ShoppingCart className="mr-2 h-4 w-4" />
                  কার্টে যোগ করুন
                </Button>
              </div>
              <div ref={mainOrderRef}>
                <Button
                  size="lg"
                  className="order-nudge h-14 w-full rounded-lg font-bangla text-[19px] font-bold shadow-md shadow-primary/25 md:text-xl"
                  disabled={!canBuy || isAdding}
                  data-order-source="inline"
                  onClick={() => { trackOrderButton('inline'); handleBuyNow(); }}
                >
                  {isAdding ? <Loader2 className="mr-2 h-5 w-5 animate-spin" /> : null}
                  এখনই অর্ডার করুন
                </Button>
              </div>
              {canBuy && !ownPrice && (product.quantity_tiers?.length ?? 0) > 0 && (
                <QuantityOffer price={product.price} tiers={product.quantity_tiers!} quantity={quantity}
                  maxQuantity={selectedStock} onChange={setQuantity} />
              )}
            </div>

            </div>
          </div>
        </div>

        {/* Below the buy box: details / delivery / questions / reviews (one open at a time), add-ons, more products. */}
        <div className="mt-8 space-y-8 md:mt-14 md:space-y-12">
          <ProductInfoAccordion productId={product.id} descriptionHtml={product.description_html} description={product.description_en}
            highlights={product.highlights} specifications={specifications} faqs={product.faqs} freeShipping={offers.freeShipping}
            reviewCount={ratingData?.reviewCount ?? 0} open={infoOpen} onOpenChange={setInfoOpen} />

          <CrossSellSection ids={product.cross_sell_ids} />

          {primaryCategory && (
            <LazyMount minHeight={280} rootMargin="600px">
              <Suspense fallback={<Skeleton className="h-48 w-full" />}>
                <RelatedProducts productId={product.id} categoryIds={[primaryCategory.id]} />
              </Suspense>
            </LazyMount>
          )}
        </div>
      </div>

      <MobileCTA
        price={product.price}
        comparePrice={product.compare_price}
        savings={offers.savings}
        freeShipping={offers.freeShipping}
        onBuyNow={handleBuyNow}
        onAddToCart={handleAddToCart}
        disabled={!canBuy}
        isAdding={isAdding}
        watchRef={mainOrderRef}
        name={name}
        imageUrl={productImages[0]?.image_url}
      />

      <AlertDialog open={!!duplicatePrompt} onOpenChange={(o) => !o && setDuplicatePrompt(null)}>
        <AlertDialogContent>
          <AlertDialogHeader>
            <AlertDialogTitle>এই পণ্যটি আগেই যোগ করেছেন</AlertDialogTitle>
            <AlertDialogDescription>
              আপনার কার্টে এই পণ্যটি <strong>{duplicatePrompt?.existingQty?.toLocaleString('bn-BD')}টি</strong> আছে। এই সংখ্যাই অর্ডার করবেন, নাকি আরও যোগ করবেন?
            </AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter className="flex-col sm:flex-row gap-2">
            <AlertDialogCancel className="mt-0">ফিরে যান</AlertDialogCancel>
            <Button
              variant="outline"
              onClick={() => {
                setDuplicatePrompt(null);
                setCheckoutOpen(true);
              }}
            >
              অর্ডার করতে এগিয়ে যান
            </Button>
            <AlertDialogAction
              onClick={() => {
                const mode = duplicatePrompt?.mode;
                setDuplicatePrompt(null);
                lockClick();
                performAdd();
                if (mode === 'buy') setCheckoutOpen(true);
                else toast.success('পণ্যের সংখ্যা বাড়ানো হয়েছে');
              }}
            >
              আরও যোগ করুন
            </AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>
    </Layout>
  );
};

export default ProductDetail;
