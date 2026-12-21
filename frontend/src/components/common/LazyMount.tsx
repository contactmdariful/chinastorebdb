import { ReactNode, useEffect, useLayoutEffect, useRef, useState } from 'react';

interface LazyMountProps {
  children: ReactNode;
  /** Reserved placeholder height (px) to prevent CLS while unmounted. */
  minHeight?: number;
  /** IntersectionObserver rootMargin. */
  rootMargin?: string;
  /** Optional className applied to placeholder wrapper. */
  className?: string;
}

/**
 * Defers rendering of its children until the placeholder scrolls near the
 * viewport. Reduces initial hydration cost and JS execution for below-the-fold
 * sections. Placeholder reserves height to avoid layout shift.
 *
 * SSR/prerender note: this component is client-only. Below-the-fold sections
 * wrapped with it will not appear in prerendered HTML — only use where SEO
 * does not depend on the content being in the initial DOM.
 */
// The app boots with createRoot (never hydration), so a prerendered snapshot
// does not force below-the-fold sections to mount: only sections already near
// the viewport mount, measured before paint so visible content never flashes.
// Everything else waits for scroll, keeping the hero image's bandwidth free.
const LazyMount = ({ children, minHeight = 400, rootMargin = '400px', className }: LazyMountProps) => {
  const ref = useRef<HTMLDivElement | null>(null);
  const [mounted, setMounted] = useState(false);

  useLayoutEffect(() => {
    const el = ref.current;
    if (mounted || !el || typeof window === 'undefined') return;
    const margin = parseInt(rootMargin, 10) || 0;
    if (el.getBoundingClientRect().top < window.innerHeight + margin) setMounted(true);
  }, [mounted, rootMargin]);

  useEffect(() => {
    if (mounted) return;
    const el = ref.current;
    if (!el) return;
    if (typeof IntersectionObserver === 'undefined') {
      setMounted(true);
      return;
    }
    const io = new IntersectionObserver(
      (entries) => {
        if (entries.some((e) => e.isIntersecting)) {
          setMounted(true);
          io.disconnect();
        }
      },
      { rootMargin }
    );
    io.observe(el);
    return () => io.disconnect();
  }, [mounted, rootMargin]);

  if (mounted) return <>{children}</>;

  return <div ref={ref} className={className} style={{ minHeight }} aria-hidden="true" />;
};

export default LazyMount;
