import { Link } from 'react-router-dom';
import { useBanners } from '@/hooks/useSettings';
import { getOptimizedImageUrl, getImageSrcSet } from '@/lib/imageUtils';
import { bannerColumns, safeLink, type SectionSettings } from '@/lib/homepageSections';

interface Props {
  settings: SectionSettings | null;
  title?: string | null;
}

const GRID = { 1: 'grid-cols-1', 2: 'grid-cols-1 sm:grid-cols-2', 3: 'grid-cols-1 sm:grid-cols-3' } as const;

/** A home-page row of banner images: the active banners given this row's placement (Admin → Online Store → Banners). */
export default function HomeBannerRow({ settings, title }: Props) {
  const { data: banners } = useBanners();
  const placement = settings?.placement;
  const items = (banners || []).filter((b) => placement && b.placement === placement);
  if (items.length === 0) return null;
  const cols = bannerColumns(settings);
  return (
    <section className="section-container" data-home-section={`banners:${placement}`}>
      {title && <h2 className="mb-3 text-lg font-bold text-foreground sm:text-xl lg:text-2xl">{title}</h2>}
      <div className={`grid gap-3 sm:gap-4 ${GRID[cols]}`}>
        {items.map((b) => {
          const img = (
            <picture>
              {b.mobile_image_url && <source media="(max-width: 639px)" srcSet={getOptimizedImageUrl(b.mobile_image_url, 768)} />}
              <img
                src={getOptimizedImageUrl(b.image_url, 900)}
                srcSet={getImageSrcSet(b.image_url, [480, 768, 1200])}
                sizes={cols === 1 ? '(min-width: 1280px) 1216px, 100vw' : '(min-width: 640px) 50vw, 100vw'}
                alt={b.title_en || ''}
                loading="lazy"
                decoding="async"
                className="h-auto w-full rounded-xl object-cover"
              />
            </picture>
          );
          const href = safeLink(b.link_url);
          if (!href) return <div key={b.id}>{img}</div>;
          return href.startsWith('/') ? (
            <Link key={b.id} to={href} className="block">{img}</Link>
          ) : (
            <a key={b.id} href={href} className="block" rel="noopener noreferrer">{img}</a>
          );
        })}
      </div>
    </section>
  );
}
