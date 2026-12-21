import { useEffect, useMemo, useRef, useState } from 'react';
import Render from '../v2/Render';
import type { PageContent } from '@/lib/lp/model';

const svg = (a: string, b: string, label: string) =>
  `data:image/svg+xml;utf8,${encodeURIComponent(`<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 800 800"><defs><linearGradient id="g" x1="0" y1="0" x2="1" y2="1"><stop offset="0" stop-color="${a}"/><stop offset="1" stop-color="${b}"/></linearGradient></defs><rect width="800" height="800" fill="url(#g)"/><circle cx="400" cy="360" r="170" fill="#fff" fill-opacity=".35"/><rect x="300" y="520" width="200" height="26" rx="13" fill="#fff" fill-opacity=".45"/><text x="400" y="395" font-family="sans-serif" font-size="110" text-anchor="middle" fill="#fff" fill-opacity=".9">${label}</text></svg>`)}`;

/** A stand-in product so template previews look finished before a real product is chosen. */
export const MOCK_PRODUCT = {
  id: 'mock', slug: null, name_en: 'Your Product', price: 990, compare_price: 1490, quantity_tiers: [],
  images: [{ image_url: svg('#94a3b8', '#475569', '1') }, { image_url: svg('#a1a1aa', '#3f3f46', '2') }, { image_url: svg('#9ca3af', '#4b5563', '3') }],
};

/** Draws a page at a fixed layout width and scales it to fit its box, so a whole design shows as a thumbnail. */
export function ScaledPreview({ content, product, layoutWidth = 1000, height, className }: { content: PageContent; product?: any; layoutWidth?: number; height: number; className?: string }) {
  const box = useRef<HTMLDivElement>(null);
  const [w, setW] = useState(300);
  useEffect(() => {
    const el = box.current; if (!el) return;
    const ro = new ResizeObserver(() => setW(el.clientWidth || 300)); ro.observe(el); setW(el.clientWidth || 300);
    return () => ro.disconnect();
  }, []);
  const k = w / layoutWidth;
  const prod = useMemo(() => product ?? MOCK_PRODUCT, [product]);
  return (
    <div ref={box} className={className} style={{ height, overflow: 'hidden', position: 'relative', pointerEvents: 'none' }} aria-hidden>
      <div style={{ width: layoutWidth, transform: `scale(${k})`, transformOrigin: 'top left' }}>
        <Render content={content} product={prod} width={layoutWidth} />
      </div>
    </div>
  );
}
