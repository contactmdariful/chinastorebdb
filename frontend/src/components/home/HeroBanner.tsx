import { Link } from 'react-router-dom';
import { getOptimizedImageUrl, getImageSrcSet } from '@/lib/imageUtils';

import { useCategoryTree } from '@/hooks/useCategoryTree';
import { useBanners } from '@/hooks/useSettings';
import {
  Carousel,
  CarouselContent,
  CarouselItem,
  type CarouselApi,
} from '@/components/ui/carousel';

import Autoplay from 'embla-carousel-autoplay';
import { useRef, useState, useCallback, useEffect } from 'react';
import { ChevronLeft, ChevronRight } from 'lucide-react';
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
import { HERO_PLACEMENT } from '@/lib/homepageSections';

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

const HeroBanner = () => {
  const { data: categories } = useCategoryTree();
  const { data: banners } = useBanners();
  const plugin = useRef(Autoplay({ delay: 5000, stopOnInteraction: true, playOnInit: false }));
  const [api, setApi] = useState<CarouselApi>();
  const [current, setCurrent] = useState(0);
  const [count, setCount] = useState(0);
  useCarouselAutoplay(api, plugin.current);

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
  const scrollTo = useCallback((index: number) => api?.scrollTo(index), [api]);

  // Slides: the admin's banners; without any, the categories (image only as well).
  const slides = (() => {
    const hero = (banners || []).filter(b => (b.placement || HERO_PLACEMENT) === HERO_PLACEMENT);
    if (hero.length > 0) {
      return hero.map(b => ({
        id: b.id,
        title: b.title_en,
        imageUrl: b.image_url,
        mobileImageUrl: b.mobile_image_url || null,
        linkUrl: b.link_url,
      }));
    }
    if (categories && categories.length > 0) {
      return categories.map(cat => ({
        id: cat.id,
        title: cat.name_en,
        imageUrl: cat.image_url || categoryImageMap[cat.slug] || '',
        mobileImageUrl: null as string | null,
        linkUrl: `/category/${cat.slug}`,
      }));
    }
    return [];
  })();

  // Phones use the 4:3 phone images only when every slide has one (all slides keep one height).
  const phoneImages = slides.length > 0 && slides.every((s) => !!s.mobileImageUrl);

  // Preload the LCP image (first slide) so the browser fetches it before hydration finishes.
  const firstImage = slides[0]?.imageUrl;
  const firstMobile = phoneImages ? slides[0]?.mobileImageUrl : null;
  useEffect(() => {
    if (!firstImage) return;
    if (document.querySelector('link[data-hero-preload]')) return;
    const links: HTMLLinkElement[] = [];
    const add = (url: string, media: string | null, widths: number[], sizes: string) => {
      const link = document.createElement('link');
      link.rel = 'preload';
      link.as = 'image';
      link.href = getOptimizedImageUrl(url, widths[widths.length - 2] ?? widths[0], 80) || url;
      const srcset = getImageSrcSet(url, widths, 80);
      if (srcset) { link.setAttribute('imagesrcset', srcset); link.setAttribute('imagesizes', sizes); }
      if (media) link.media = media;
      link.setAttribute('fetchpriority', 'high');
      link.setAttribute('data-hero-preload', 'true');
      document.head.appendChild(link);
      links.push(link);
    };
    if (firstMobile) {
      add(firstMobile, '(max-width: 639px)', [480, 768, 1080], '100vw');
      add(firstImage, '(min-width: 640px)', [768, 1200, 1600], '(min-width: 1280px) 1216px, 100vw');
    } else {
      add(firstImage, null, [480, 768, 1200, 1600], '(min-width: 1280px) 1216px, 100vw');
    }
    return () => { links.forEach((l) => l.remove()); };
  }, [firstImage, firstMobile]);

  const frame = phoneImages ? 'aspect-[4/3] sm:aspect-[8/3]' : 'aspect-[8/3]';

  // Image only: no text, buttons, overlay or zoom over the admin's design. A banner with a link is a link.
  const renderSlide = (slide: (typeof slides)[number] | null, isFirst: boolean) => {
    const img = slide?.imageUrl ? (
      <picture>
        {phoneImages && slide.mobileImageUrl && (
          <source media="(max-width: 639px)" srcSet={getImageSrcSet(slide.mobileImageUrl, [480, 768, 1080], isFirst ? 80 : 75) || slide.mobileImageUrl} sizes="100vw" />
        )}
        <img
          src={getOptimizedImageUrl(slide.imageUrl, 1200, isFirst ? 80 : 75)}
          srcSet={getImageSrcSet(slide.imageUrl, [480, 768, 1200, 1600], isFirst ? 80 : 75) || undefined}
          sizes="(min-width: 1280px) 1216px, 100vw"
          alt={slide.title || 'Banner'}
          className="h-full w-full object-cover"
          loading={isFirst ? 'eager' : 'lazy'}
          fetchPriority={isFirst ? 'high' : undefined}
          decoding="async"
          width={1600}
          height={600}
          draggable={false}
        />
      </picture>
    ) : (
      <div className="h-full w-full bg-muted" />
    );
    const link = slide?.linkUrl?.trim();
    const body = <div className={`relative w-full overflow-hidden bg-muted ${frame}`}>{img}</div>;
    if (!link) return body;
    return /^https?:\/\//i.test(link)
      ? <a href={link} className="block" aria-label={slide?.title || 'Banner'}>{body}</a>
      : <Link to={link} className="block" aria-label={slide?.title || 'Banner'}>{body}</Link>;
  };

  const shell = (children: React.ReactNode) => (
    <div className="container mx-auto px-4 pt-3 sm:px-6 sm:pt-5 lg:px-8" data-hero>
      <div className="relative overflow-hidden rounded-xl sm:rounded-2xl">{children}</div>
    </div>
  );

  if (slides.length === 0) return shell(renderSlide(null, true));
  if (slides.length === 1) return shell(renderSlide(slides[0], true));

  return shell(
    <div className="group/hero relative">
      <Carousel plugins={[plugin.current]} className="w-full" opts={{ loop: true }} setApi={setApi}>
        <CarouselContent className="ml-0">
          {slides.map((s, index) => (
            <CarouselItem key={s.id} className="pl-0">
              {renderSlide(s, index === 0)}
            </CarouselItem>
          ))}
        </CarouselContent>
      </Carousel>

      <button
        onClick={scrollPrev}
        className="absolute left-3 top-1/2 hidden h-10 w-10 -translate-y-1/2 items-center justify-center rounded-full bg-black/30 text-white opacity-0 backdrop-blur-sm transition-opacity hover:bg-black/50 group-hover/hero:opacity-100 sm:flex"
        aria-label="Previous"
      >
        <ChevronLeft className="h-5 w-5" />
      </button>
      <button
        onClick={scrollNext}
        className="absolute right-3 top-1/2 hidden h-10 w-10 -translate-y-1/2 items-center justify-center rounded-full bg-black/30 text-white opacity-0 backdrop-blur-sm transition-opacity hover:bg-black/50 group-hover/hero:opacity-100 sm:flex"
        aria-label="Next"
      >
        <ChevronRight className="h-5 w-5" />
      </button>

      {count > 1 && (
        <div className="absolute bottom-2 left-1/2 flex -translate-x-1/2 gap-2 sm:bottom-3">
          {Array.from({ length: count }).map((_, i) => (
            <button
              key={i}
              onClick={() => scrollTo(i)}
              className={`box-content h-1.5 rounded-full bg-clip-content p-2 -m-2 transition-all duration-300 ${
                i === current ? 'w-6 bg-primary' : 'w-1.5 bg-white/70 hover:bg-white'
              }`}
              aria-label={`Go to slide ${i + 1}`}
            />
          ))}
        </div>
      )}
    </div>
  );
};

export default HeroBanner;
