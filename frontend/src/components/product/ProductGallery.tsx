import { useState, useCallback, useEffect, useRef } from 'react';
import { Dialog, DialogContent, DialogTitle } from '@/components/ui/dialog';
import { Button } from '@/components/ui/button';
import { ChevronLeft, ChevronRight, Play, ZoomIn, Cpu } from 'lucide-react';
import { ProductImage } from '@/types/database';
import ProductVideo from './ProductVideo';
import ProductOfferBadges from './ProductOfferBadges';
import { cn } from '@/lib/utils';
import { getOptimizedImageUrl, getImageSrcSet } from '@/lib/imageUtils';
import { clarityEvent } from '@/lib/clarityEvents';

interface ProductGalleryProps {
  images: ProductImage[];
  videoUrl?: string | null;
  productName: string;
  discountPercent?: number;
  freeShipping?: boolean;
  limitedOffer?: boolean;
  selectedVariantImage?: string | null;
  /** Tapping an offer badge orders (the badges look like buttons, so they act like one). */
  onOfferClick?: () => void;
  /** Every variant is out of stock: blur the photo and say so. */
  soldOut?: boolean;
}

// Mobile shows the photo at the viewport width minus the page's 12 px gutters;
// a 720w candidate fits common 1.75x phones instead of downloading 900w.
const GALLERY_WIDTHS = [400, 600, 720, 900];
const GALLERY_SIZES = '(max-width: 768px) calc(100vw - 24px), 50vw';
/** Autoplay: next photo every 3 s; a tap/swipe/hover pauses it for a while. */
export const GALLERY_AUTOPLAY_MS = 3000;
const GALLERY_RESUME_AFTER_MS = 8000;

const ProductGallery = ({ images, videoUrl, productName, discountPercent = 0, freeShipping = false, limitedOffer = false, selectedVariantImage, onOfferClick, soldOut = false }: ProductGalleryProps) => {
  const [selectedIndex, setSelectedIndex] = useState(0);
  const [isZoomOpen, setIsZoomOpen] = useState(false);
  const [overrideImage, setOverrideImage] = useState<string | null>(null);
  const [pausedUntil, setPausedUntil] = useState(0);
  
  // When a variant image is selected, show it as override
  useEffect(() => {
    if (selectedVariantImage) {
      setOverrideImage(selectedVariantImage);
    } else {
      setOverrideImage(null);
    }
  }, [selectedVariantImage]);

  const hasVideo = !!videoUrl;
  const totalItems = images.length + (hasVideo ? 1 : 0);
  const isVideoSelected = !overrideImage && hasVideo && selectedIndex === 0;
  const getImageIndex = (index: number) => hasVideo ? index - 1 : index;
  
  const handlePrev = useCallback(() => {
    setPausedUntil(Date.now() + GALLERY_RESUME_AFTER_MS);
    setOverrideImage(null);
    setSelectedIndex((prev) => (prev - 1 + totalItems) % totalItems);
  }, [totalItems]);
  
  const handleNext = useCallback(() => {
    setPausedUntil(Date.now() + GALLERY_RESUME_AFTER_MS);
    setOverrideImage(null);
    setSelectedIndex((prev) => (prev + 1) % totalItems);
  }, [totalItems]);
  
  // ── Autoplay (right-to-left slide) ─────────────────────────────────────────
  // Runs only with 2+ photos, while a photo (not the video / a variant image) is
  // shown, the gallery is on screen, the tab is visible and motion is allowed.
  // Any user interaction pauses it; it resumes after GALLERY_RESUME_AFTER_MS.
  const galleryRef = useRef<HTMLDivElement>(null);
  const [hovering, setHovering] = useState(false);
  const [onScreen, setOnScreen] = useState(true);
  const pauseAutoplay = useCallback(() => setPausedUntil(Date.now() + GALLERY_RESUME_AFTER_MS), []);
  useEffect(() => {
    const el = galleryRef.current;
    if (!el || typeof IntersectionObserver === 'undefined') return;
    const observer = new IntersectionObserver(([entry]) => setOnScreen(entry.isIntersecting), { threshold: 0.4 });
    observer.observe(el);
    return () => observer.disconnect();
  }, []);
  const photoCount = images.length;
  const autoplayEnabled = photoCount > 1 && !overrideImage && !isZoomOpen && !hovering && onScreen
    && !(hasVideo && selectedIndex === 0);
  useEffect(() => {
    if (!autoplayEnabled) return;
    if (typeof window.matchMedia === 'function' && window.matchMedia('(prefers-reduced-motion: reduce)').matches) return;
    const timer = window.setInterval(() => {
      if (document.hidden || Date.now() < pausedUntil) return;
      setSelectedIndex((prev) => {
        const first = hasVideo ? 1 : 0;
        const next = prev + 1;
        return next >= totalItems ? first : next;
      });
    }, GALLERY_AUTOPLAY_MS);
    return () => window.clearInterval(timer);
  }, [autoplayEnabled, pausedUntil, hasVideo, totalItems]);

  // Photos after the first are only requested once the slider is about to show
  // them, so autoplay never competes with the first photo (mobile LCP).
  const [loadedUpTo, setLoadedUpTo] = useState(0);
  const photoIndex = Math.max(0, getImageIndex(selectedIndex));
  useEffect(() => {
    if (!autoplayEnabled && photoIndex === 0) return;
    setLoadedUpTo((prev) => Math.max(prev, Math.min(photoCount - 1, photoIndex + 1)));
  }, [autoplayEnabled, photoIndex, photoCount]);

  const handleThumbnailClick = (index: number) => {
    pauseAutoplay();
    setOverrideImage(null);
    setSelectedIndex(index);
  };
  
  const handleZoom = () => {
    if (isVideoSelected) return;
    setZoomIndex(overrideImage ? -1 : photoIndex);
    setIsZoomOpen(true);
    clarityEvent('gallery_open');
  };

  // Full-screen viewer: swipe or arrows move through every photo.
  const [zoomIndex, setZoomIndex] = useState(0);
  const zoomUrl = zoomIndex < 0 ? overrideImage : images[zoomIndex]?.image_url ?? null;
  const zoomStep = (d: number) => { if (photoCount > 1) setZoomIndex((i) => ((i < 0 ? 0 : i) + d + photoCount) % photoCount); };
  const zoomTouch = useRef<number | null>(null);

  // Touch handling
  const [touchStart, setTouchStart] = useState<number | null>(null);
  const [touchEnd, setTouchEnd] = useState<number | null>(null);
  const minSwipeDistance = 50;

  const onTouchStart = (e: React.TouchEvent) => {
    setPausedUntil(Date.now() + GALLERY_RESUME_AFTER_MS);
    setTouchEnd(null);
    setTouchStart(e.targetTouches[0].clientX);
  };
  const onTouchMove = (e: React.TouchEvent) => setTouchEnd(e.targetTouches[0].clientX);
  const onTouchEnd = () => {
    if (!touchStart || !touchEnd) return;
    const distance = touchStart - touchEnd;
    if (distance > minSwipeDistance) handleNext();
    if (distance < -minSwipeDistance) handlePrev();
  };

  // Determine main display image
  const mainImageUrl = overrideImage 
    || images[getImageIndex(selectedIndex)]?.image_url 
    || null;

  // Preload the first gallery photo (the mobile LCP image). Prerender hoists
  // this link right after <meta charset> so the download starts before app
  // JS/CSS. Only the initial photo: later selections use the normal <img>.
  const firstPhotoUrl = !hasVideo ? images[0]?.image_url ?? null : null;
  useEffect(() => {
    if (!firstPhotoUrl || document.querySelector('link[data-product-image-preload]')) return;
    const href = getOptimizedImageUrl(firstPhotoUrl, 600);
    if (!href) return;
    const link = document.createElement('link');
    link.rel = 'preload';
    link.as = 'image';
    link.href = href;
    const srcset = getImageSrcSet(firstPhotoUrl, GALLERY_WIDTHS);
    if (srcset) {
      link.setAttribute('imagesrcset', srcset);
      link.setAttribute('imagesizes', GALLERY_SIZES);
    }
    link.setAttribute('fetchpriority', 'high');
    link.setAttribute('data-product-image-preload', 'true');
    document.head.appendChild(link);
    return () => link.remove();
  }, [firstPhotoUrl]);

  const thumbnails = (
    <>
      {hasVideo && (
        <Button
          variant="ghost"
          aria-label="Show product video"
          aria-pressed={!overrideImage && selectedIndex === 0}
          onClick={() => handleThumbnailClick(0)}
          className={cn(
            "flex-shrink-0 rounded-lg overflow-hidden border-2 transition-colors relative",
            "w-16 h-16 p-0",
            !overrideImage && selectedIndex === 0 ? "border-primary" : "border-transparent hover:border-muted-foreground/30"
          )}
        >
          {images[0] ? (
            <img src={getOptimizedImageUrl(images[0].image_url, 80)} alt="Video" className="w-full h-full object-cover opacity-70" loading="lazy" decoding="async" width={64} height={64} />
          ) : (
            <div className="w-full h-full bg-muted" />
          )}
          <div className="absolute inset-0 flex items-center justify-center bg-black/30">
            <Play className="h-5 w-5 text-white fill-white" />
          </div>
        </Button>
      )}
      {images.map((image, index) => {
        const thumbIdx = hasVideo ? index + 1 : index;
        return (
          <Button
            variant="ghost"
            aria-label={`Show product image ${index + 1}`}
            aria-pressed={!overrideImage && selectedIndex === thumbIdx}
            key={image.id}
            onClick={() => handleThumbnailClick(thumbIdx)}
            className={cn(
              "flex-shrink-0 rounded-lg overflow-hidden border-2 transition-colors",
              "w-16 h-16 p-0",
              !overrideImage && selectedIndex === thumbIdx ? "border-primary" : "border-transparent hover:border-muted-foreground/30"
            )}
          >
            <img src={getOptimizedImageUrl(image.image_url, 80)} alt={`${productName} ${index + 1}`} className="w-full h-full object-cover" loading="lazy" decoding="async" width={64} height={64} />
          </Button>
        );
      })}
    </>
  );

  return (
    <div className={cn("min-w-0 space-y-3", totalItems > 1 && "md:flex md:flex-row-reverse md:items-start md:gap-3 md:space-y-0")}>
      {/* Main Display */}
      <div className="min-w-0 flex-1 space-y-3">
      <div 
        ref={galleryRef}
        className="relative aspect-square overflow-hidden rounded-lg border border-border bg-muted"
        onPointerEnter={(e) => { if (e.pointerType === 'mouse') setHovering(true); }}
        onPointerLeave={(e) => { if (e.pointerType === 'mouse') setHovering(false); }}
        onTouchStart={onTouchStart}
        onTouchMove={onTouchMove}
        onTouchEnd={onTouchEnd}
      >
        {isVideoSelected && videoUrl ? (
          <ProductVideo url={videoUrl} autoPlay className="w-full h-full object-cover" />
        ) : overrideImage ? (
          <img
            src={getOptimizedImageUrl(overrideImage, 600)}
            srcSet={getImageSrcSet(overrideImage, GALLERY_WIDTHS)}
            sizes={GALLERY_SIZES}
            alt={`${productName} - ChinaStoreBD`}
            className="w-full h-full object-contain cursor-zoom-in"
            width={600}
            height={600}
          />
        ) : photoCount > 0 ? (
          <div
            className="flex h-full w-full transition-transform duration-500 ease-out motion-reduce:transition-none"
            style={{ transform: `translateX(-${photoIndex * 100}%)` }}
            data-gallery-track
          >
            {images.map((image, i) => (
              i === 0 ? (
                <img
                  key={image.id}
                  src={getOptimizedImageUrl(image.image_url, 600)}
                  srcSet={getImageSrcSet(image.image_url, GALLERY_WIDTHS)}
                  sizes={GALLERY_SIZES}
                  alt={`${productName} - ChinaStoreBD`}
                  className="h-full w-full flex-none object-contain cursor-zoom-in"
                  loading="eager"
                  fetchPriority="high"
                  width={600}
                  height={600}
                />
              ) : i <= loadedUpTo ? (
                <img
                  key={image.id}
                  src={getOptimizedImageUrl(image.image_url, 600)}
                  srcSet={getImageSrcSet(image.image_url, GALLERY_WIDTHS)}
                  sizes={GALLERY_SIZES}
                  alt={`${productName} ${i + 1} - ChinaStoreBD`}
                  className="h-full w-full flex-none object-contain cursor-zoom-in"
                  decoding="async"
                  width={600}
                  height={600}
                  aria-hidden={i !== photoIndex}
                />
              ) : (
                <div key={image.id} className="h-full w-full flex-none" aria-hidden />
              )
            ))}
          </div>
        ) : (
          <div className="w-full h-full flex items-center justify-center bg-muted">
            <Cpu className="h-16 w-16 text-muted-foreground/20" />
          </div>
        )}
        
        {totalItems > 1 && (
          <>
            <Button aria-label="Previous product image" variant="ghost" size="icon" className="absolute z-10 left-2 top-1/2 -translate-y-1/2 bg-background/80 hover:bg-background/90 hidden md:flex" onClick={handlePrev}>
              <ChevronLeft className="h-5 w-5" />
            </Button>
            <Button aria-label="Next product image" variant="ghost" size="icon" className="absolute z-10 right-2 top-1/2 -translate-y-1/2 bg-background/80 hover:bg-background/90 hidden md:flex" onClick={handleNext}>
              <ChevronRight className="h-5 w-5" />
            </Button>
          </>
        )}
        
        {!isVideoSelected && mainImageUrl && (
          <>
          <Button variant="ghost" aria-label="Enlarge product image" className="absolute inset-0 h-full w-full rounded-none p-0 cursor-zoom-in hover:bg-transparent" onClick={handleZoom} />
          <Button aria-label="Zoom product image" variant="ghost" size="icon" className="absolute top-2 right-2 min-h-11 min-w-11 bg-background/80 hover:bg-background/90" onClick={handleZoom}>
            <ZoomIn className="h-4 w-4" />
          </Button>
          </>
        )}
        
        {soldOut && (
          <div className="absolute inset-0 z-20 flex items-center justify-center bg-background/55 backdrop-blur-[3px]" data-testid="sold-out-overlay">
            <span className="rounded-lg bg-foreground/85 px-5 py-2.5 text-lg font-bold tracking-wide text-background shadow-lg sm:text-xl">Out of Stock</span>
          </div>
        )}

        <ProductOfferBadges discountPercent={discountPercent} freeShipping={freeShipping} limitedOffer={limitedOffer} onClick={onOfferClick} />

        {/* Mobile dots */}
        {totalItems > 1 && !overrideImage && (
          <div className="hidden">
            {Array.from({ length: totalItems }).map((_, i) => (
              <Button
                variant="ghost"
                key={i}
                aria-label={hasVideo && i === 0 ? 'Show product video' : `Show product image ${hasVideo ? i : i + 1}`}
                aria-pressed={i === selectedIndex}
                onClick={() => handleThumbnailClick(i)}
                className="h-6 w-6 min-w-6 rounded-full p-0 hover:bg-transparent"
              >
                <span aria-hidden="true" className={cn("w-2 h-2 rounded-full transition-colors", i === selectedIndex ? "bg-primary" : "bg-background/60")} />
              </Button>
            ))}
          </div>
        )}
      </div>
      </div>
      
      {/* Thumbnails: vertical on desktop, horizontal on mobile */}
      {totalItems > 1 && (
        <div className="flex gap-2 overflow-x-auto pb-1 scrollbar-thin md:flex-col md:overflow-x-hidden md:overflow-y-auto md:max-h-[500px] md:w-[72px] md:flex-shrink-0 md:pb-0">
          {thumbnails}
        </div>
      )}
      
      {/* Zoom Modal */}
      <Dialog open={isZoomOpen} onOpenChange={setIsZoomOpen}>
        <DialogContent aria-describedby={undefined} className="max-w-4xl w-full p-0 bg-offer/95 [&>button]:min-h-11 [&>button]:min-w-11 [&>button]:bg-offer/80 [&>button]:text-offer-foreground">
          <DialogTitle className="sr-only">{productName} — enlarged image</DialogTitle>
          {zoomUrl && (
            <div
              className="relative"
              onTouchStart={(e) => { zoomTouch.current = e.targetTouches[0].clientX; }}
              onTouchEnd={(e) => {
                const start = zoomTouch.current; zoomTouch.current = null;
                if (start === null) return;
                const d = start - e.changedTouches[0].clientX;
                if (Math.abs(d) > minSwipeDistance) zoomStep(d > 0 ? 1 : -1);
              }}
            >
              <img src={getOptimizedImageUrl(zoomUrl, 1200, 90)} alt={productName} className="w-full h-auto max-h-[90vh] object-contain" />
              {photoCount > 1 && zoomIndex >= 0 && (
                <>
                  <Button aria-label="আগের ছবি" variant="ghost" size="icon" className="absolute left-2 top-1/2 h-11 w-11 -translate-y-1/2 bg-background/80" onClick={() => zoomStep(-1)}>
                    <ChevronLeft className="h-5 w-5" />
                  </Button>
                  <Button aria-label="পরের ছবি" variant="ghost" size="icon" className="absolute right-2 top-1/2 h-11 w-11 -translate-y-1/2 bg-background/80" onClick={() => zoomStep(1)}>
                    <ChevronRight className="h-5 w-5" />
                  </Button>
                  <span className="absolute bottom-2 left-1/2 -translate-x-1/2 rounded-full bg-background/80 px-2 py-0.5 text-xs font-medium">{zoomIndex + 1} / {photoCount}</span>
                </>
              )}
            </div>
          )}
        </DialogContent>
      </Dialog>
    </div>
  );
};

export default ProductGallery;
