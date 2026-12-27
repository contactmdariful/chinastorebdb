import { Suspense } from 'react';
import Layout from '@/components/layout/Layout';
import HeroBanner from '@/components/home/HeroBanner';
import { useHomepageSections } from '@/hooks/useHomepageSections';
import { useSiteInfo } from '@/hooks/useSettings';
import SEOHead from '@/components/common/SEOHead';
import LazyMount from '@/components/common/LazyMount';
import { lazyWithRetry } from '@/lib/lazyWithRetry';

import { getPublicOrigin } from '@/lib/utils';
import { sectionSettings, sectionType } from '@/lib/homepageSections';
import HomeBannerRow from '@/components/home/HomeBannerRow';
import HomeRichText from '@/components/home/HomeRichText';

const CategoryShowcase = lazyWithRetry(() => import('@/components/home/CategoryShowcase'));
const ProductSection = lazyWithRetry(() => import('@/components/home/ProductSection'));

/** Order and content come from Admin → Content → Homepage (drag to reorder, hide, rename, add a category row). */
const DEFAULT_SECTIONS = [
  { section_key: 'category_showcase', title_en: null, subtitle_en: null, is_visible: true, settings: null },
  { section_key: 'featured_products', title_en: null, subtitle_en: null, is_visible: true, settings: null },
  { section_key: 'new_arrivals', title_en: null, subtitle_en: null, is_visible: true, settings: null },
];


const Index = () => {
  const { data: sections } = useHomepageSections();
  const { data: siteInfo } = useSiteInfo();

  const siteName = siteInfo?.name_en || 'ChinaStoreBD';

  const ordered = (sections && sections.length ? [...sections].sort((a, b) => a.sort_order - b.sort_order) : DEFAULT_SECTIONS)
    .filter((s) => s.is_visible !== false);

  const renderSection = (s: (typeof ordered)[number]) => {
    const settings = sectionSettings(s);
    const type = sectionType(s);
    if (type === 'banner_row') return <HomeBannerRow key={s.section_key} settings={settings} title={s.title_en} />;
    if (type === 'rich_text') return <HomeRichText key={s.section_key} title={s.title_en} subtitle={s.subtitle_en} settings={settings} />;
    if (s.section_key === 'category_showcase') {
      return (
        <LazyMount key={s.section_key} minHeight={330}>
          <Suspense fallback={<div aria-hidden="true" className="min-h-[330px]" />}>
            <CategoryShowcase title={s.title_en} />
          </Suspense>
        </LazyMount>
      );
    }
    let props: { title: string; subtitle?: string | null; href: string; featured?: boolean; categorySlug?: string } | null = null;
    if (s.section_key === 'featured_products') props = { title: s.title_en || 'Featured Products', subtitle: s.subtitle_en, href: '/shop', featured: true };
    else if (s.section_key === 'new_arrivals') props = { title: s.title_en || 'New Arrivals', subtitle: s.subtitle_en, href: '/shop' };
    else if (type === 'category_products' && settings?.category_slug) {
      props = { title: s.title_en || 'Products', subtitle: s.subtitle_en, href: `/category/${settings.category_slug}`, categorySlug: settings.category_slug };
    }
    if (!props) return null;
    return (
      <LazyMount key={s.section_key} minHeight={700}>
        <Suspense fallback={<div aria-hidden="true" className="min-h-[700px]" />}>
          <ProductSection {...props} />
        </Suspense>
      </LazyMount>
    );
  };

  const jsonLd = [
    {
      '@context': 'https://schema.org',
      '@type': 'Organization',
      name: siteName,
      url: getPublicOrigin(),
      ...(siteInfo?.logo_url && { logo: siteInfo.logo_url }),
      ...(siteInfo?.email && { email: siteInfo.email }),
      ...(siteInfo?.phone && { telephone: siteInfo.phone }),
    },
    {
      '@context': 'https://schema.org',
      '@type': 'WebSite',
      name: siteName,
      url: getPublicOrigin(),
      potentialAction: {
        '@type': 'SearchAction',
        target: `${getPublicOrigin()}/shop?search={search_term_string}`,
        'query-input': 'required name=search_term_string',
      },
    },
  ];

  return (
    <Layout>
      <SEOHead
        title="Online Shopping in Bangladesh"
        description={`${siteName} — Shop electronics, fashion, home, kitchen & lifestyle products at the best prices with fast nationwide delivery.`}
        canonicalPath="/"
        jsonLd={jsonLd}
      />

      {/* Hero — full bleed. Rendered synchronously; never gated on Supabase
          settings. Homepage sections are consulted only for below-the-fold
          modules so Hero paints on first hydration. */}
      <HeroBanner />

      {/* Visually hidden H1 preserves semantic heading for SEO */}
      <h1 className="sr-only">{siteName} — Online Shopping in Bangladesh</h1>

      {/* Content sections with generous spacing. Below-the-fold sections are
          gated on IntersectionObserver so their chunks + queries defer until
          near-viewport, cutting hydration work on initial load. */}
      {/* Each section reserves its own height while its code/data load so the
          footer never jumps (desktop CLS). */}
      {ordered.map(renderSection)}

    </Layout>
  );

};

export default Index;
