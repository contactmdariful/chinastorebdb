import { useEffect } from 'react';
import type { CarouselApi } from '@/components/ui/carousel';

interface AutoplayControl { play: () => void; stop: () => void }

/** Preserve visible autoplay, but don't run hidden carousels or compete with initial loading. */
export function useCarouselAutoplay(api: CarouselApi, autoplay: AutoplayControl) {
  useEffect(() => {
    if (!api) return;
    const motion = window.matchMedia('(prefers-reduced-motion: reduce)');
    let visible = false;
    let loaded = document.readyState === 'complete';
    const sync = () => {
      if (visible && loaded && !document.hidden && !motion.matches) autoplay.play();
      else autoplay.stop();
    };
    const onLoad = () => { loaded = true; sync(); };
    const observer = new IntersectionObserver(([entry]) => { visible = !!entry?.isIntersecting; sync(); });
    observer.observe(api.rootNode());
    window.addEventListener('load', onLoad, { once: true });
    document.addEventListener('visibilitychange', sync);
    motion.addEventListener('change', sync);
    sync();
    return () => {
      observer.disconnect();
      window.removeEventListener('load', onLoad);
      document.removeEventListener('visibilitychange', sync);
      motion.removeEventListener('change', sync);
      autoplay.stop();
    };
  }, [api, autoplay]);
}