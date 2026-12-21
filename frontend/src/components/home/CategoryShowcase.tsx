import { Link } from 'react-router-dom';
import { useCategoryTree } from '@/hooks/useCategoryTree';
import { Grid3X3, ArrowRight, ChevronLeft, ChevronRight } from 'lucide-react';
import { cn } from '@/lib/utils';
import { getOptimizedImageUrl } from '@/lib/imageUtils';

import { Carousel, CarouselContent, CarouselItem, type CarouselApi } from '@/components/ui/carousel';
import Autoplay from 'embla-carousel-autoplay';
import { useCallback, useEffect, useRef, useState } from 'react';
import { Button } from '@/components/ui/button';
import { useCarouselAutoplay } from '@/hooks/useCarouselAutoplay';

import homeApplianceImg from '@/assets/categories/home-appliance.webp';
import kitchenImg from '@/assets/categories/kitchen.webp';
import livingRoomImg from '@/assets/categories/living-room.webp';
import washroomImg from '@/assets/categories/washroom.webp';
import fashionLifestyleImg from '@/assets/categories/fashion-lifestyle.webp';
import mensFashionImg from '@/assets/categories/mens-fashion.webp';
import womensFashionImg from '@/assets/categories/womens-fashion.webp';
import bagImg from '@/assets/categories/bag.webp';
import healthBeautyImg from '@/assets/categories/health-beauty.webp';
import mensHealthImg from '@/assets/categories/mens-health.webp';
import womensHealthImg from '@/assets/categories/womens-health.webp';
import cleaningSuppliesImg from '@/assets/categories/cleaning-supplies.webp';
import toysKidsBabyImg from '@/assets/categories/toys-kids-baby.webp';
import accessoriesImg from '@/assets/categories/accessories.webp';

const categoryImageMap: Record<string, string> = {
  'home-appliance': homeApplianceImg,
  'kitchen': kitchenImg,
  'living-room': livingRoomImg,
  'washroom': washroomImg,
  'fashion-lifestyle': fashionLifestyleImg,
  'mens-fashion': mensFashionImg,
  'womens-fashion': womensFashionImg,
  'bag': bagImg,
  'health-beauty': healthBeautyImg,
  'mens-health': mensHealthImg,
  'womens-health': womensHealthImg,
  'cleaning-supplies': cleaningSuppliesImg,
  'toys-kids-baby': toysKidsBabyImg,
  'accessories': accessoriesImg,
};

const CategoryShowcase = ({ title = 'Shop by Category' }: { title?: string | null }) => {
  const { data: categories } = useCategoryTree();
  const [api, setApi] = useState<CarouselApi>();
  const [current, setCurrent] = useState(0);
  const [count, setCount] = useState(0);
  const autoplayRef = useRef(Autoplay({ delay: 3000, stopOnInteraction: false, stopOnMouseEnter: true, playOnInit: false }));
  useCarouselAutoplay(api, autoplayRef.current);

  useEffect(() => {
    if (!api) return;
    setCount(api.scrollSnapList().length);
    setCurrent(api.selectedScrollSnap());
    const onSelect = () => setCurrent(api.selectedScrollSnap());
    api.on('select', onSelect);
    return () => { api.off('select', onSelect); };
  }, [api]);

  const scrollPrev = useCallback(() => api?.scrollPrev(), [api]);
  const scrollNext = useCallback(() => api?.scrollNext(), [api]);

  // Keep the section's height reserved while categories load: collapsing it
  // pulls lower sections into view (mounting them early) and shifts layout.
  if (!categories) return <div aria-hidden="true" className="min-h-[330px]" />;
  const displayCategories = categories;
  if (displayCategories.length === 0) return null;

  return (
    <section className="section-container">
      {/* Section header with nav arrows */}
      <div className="flex flex-col sm:flex-row sm:items-end justify-between mb-4 sm:mb-8 gap-2 sm:gap-0">
        <div>
          <h2 className="text-lg sm:text-xl lg:text-2xl font-bold text-foreground">{title || 'Shop by Category'}</h2>
          <div className="h-1 w-10 rounded-full bg-primary mt-2" />
        </div>
        <div className="flex items-center gap-2">
          <Button variant="outline" size="icon" className="h-8 w-8 sm:h-9 sm:w-9 rounded-full border-border/60 hover:bg-primary hover:text-primary-foreground transition-colors" aria-label="Previous categories" onClick={scrollPrev}>
            <ChevronLeft className="h-4 w-4" />
          </Button>
          <Button variant="outline" size="icon" className="h-8 w-8 sm:h-9 sm:w-9 rounded-full border-border/60 hover:bg-primary hover:text-primary-foreground transition-colors" aria-label="Next categories" onClick={scrollNext}>
            <ChevronRight className="h-4 w-4" />
          </Button>
          <Link to="/shop" className="text-xs sm:text-sm font-semibold text-primary hover:text-primary/80 flex items-center gap-1 transition-colors ml-1 sm:ml-2">
            View All <ArrowRight className="h-3.5 w-3.5" />
          </Link>
        </div>
      </div>

      {/* Carousel */}
      <Carousel
        setApi={setApi}
        opts={{ loop: true, align: 'start' }}
        plugins={[autoplayRef.current]}
        className="w-full"
      >
        <CarouselContent className="-ml-2 sm:-ml-3">
          {displayCategories.map((category) => (
            <CarouselItem key={category.id} className="pl-2 sm:pl-3 basis-1/3 sm:basis-1/4 lg:basis-[12.5%]">
              <Link
                to={`/category/${category.slug}`}
                className="group block"
              >
                <div className="relative aspect-square overflow-hidden rounded-xl">
                  {(() => {
                    const imgSrc = category.image_url || categoryImageMap[category.slug];
                    return imgSrc ? (
                      <img
                        src={getOptimizedImageUrl(imgSrc, 300, 75)}
                        alt={category.name_en}
                        className="w-full h-full object-cover transition-transform duration-700 group-hover:scale-110"
                        loading="lazy"
                        decoding="async"
                        width={300}
                        height={300}
                      />
                    ) : (
                      <div className="w-full h-full flex items-center justify-center bg-gradient-to-br from-muted to-muted/60">
                        <Grid3X3 className="h-12 w-12 text-muted-foreground/20" />
                      </div>
                    );
                  })()}
                  <div className="absolute inset-0 bg-gradient-to-t from-secondary/80 via-secondary/20 to-transparent opacity-80 group-hover:opacity-90 transition-opacity duration-300" />
                  <div className="absolute bottom-0 left-0 right-0 p-2 sm:p-3">
                    <span className="text-xs sm:text-sm font-semibold text-white leading-tight line-clamp-2 drop-shadow-lg">
                      {category.name_en}
                    </span>
                  </div>
                </div>
              </Link>
            </CarouselItem>
          ))}
        </CarouselContent>
      </Carousel>

      {/* Dot indicators */}
      {count > 1 && (
        <div className="flex justify-center gap-1.5 mt-6">
          {Array.from({ length: count }).map((_, i) => (
            <button
              key={i}
              onClick={() => api?.scrollTo(i)}
              aria-label={`Go to slide ${i + 1}`}
              className={cn(
                "h-2 py-2 px-2 -mx-2 -my-2 box-content bg-clip-content rounded-full transition-all duration-300",
                i === current ? "w-6 bg-primary" : "w-2 bg-border hover:bg-muted-foreground/40"
              )}
            />
          ))}
        </div>
      )}
    </section>
  );
};

export default CategoryShowcase;
