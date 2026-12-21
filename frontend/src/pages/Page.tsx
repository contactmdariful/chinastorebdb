import { useParams } from 'react-router-dom';
import Layout from '@/components/layout/Layout';
import { useStaticPage } from '@/hooks/useStaticPages';
import { Skeleton } from '@/components/ui/skeleton';
import { Button } from '@/components/ui/button';
import { useNavigate } from 'react-router-dom';
import DOMPurify from 'dompurify';
import SEOHead from '@/components/common/SEOHead';
import BreadcrumbSchema from '@/components/common/BreadcrumbSchema';
import { getPublicOrigin } from '@/lib/utils';

import AboutUs from './AboutUs';
import ContactUs from './ContactUs';
import ShippingPolicy from './ShippingPolicy';
import ReturnPolicy from './ReturnPolicy';
import PrivacyPolicy from './PrivacyPolicy';
import TermsConditions from './TermsConditions';

const Page = () => {
  const { slug } = useParams<{ slug: string }>();
  const navigate = useNavigate();
  const { data: page, isLoading } = useStaticPage(slug || '');

  // Admin → Static Pages decides: a published page with content shows exactly that content.
  // The built-in pages are only a fallback while a page has no content yet (contact keeps its form/details).
  const live = page && page.is_published !== false ? page : null;
  const hasContent = !!live?.content_en?.replace(/<[^>]*>/g, '').trim();
  const builtIn: Record<string, () => JSX.Element> = {
    'about-us': () => <AboutUs />, 'shipping-policy': () => <ShippingPolicy />, 'return-policy': () => <ReturnPolicy />,
    'privacy-policy': () => <PrivacyPolicy />, 'terms-conditions': () => <TermsConditions />,
  };
  if (slug === 'contact-us') return <ContactUs />;
  if (!isLoading && slug && builtIn[slug] && !hasContent) return builtIn[slug]();

  if (isLoading) {
    return (
      <Layout>
        <div className="container mx-auto px-4 sm:px-6 lg:px-8 py-8">
          <Skeleton className="h-10 w-1/2 mb-4" />
          <Skeleton className="h-64 w-full" />
        </div>
      </Layout>
    );
  }

  if (!live) {
    return (
      <Layout>
        <div className="container mx-auto px-4 sm:px-6 lg:px-8 py-16 text-center">
          <h1 className="text-2xl font-bold mb-4">Page not found</h1>
          <Button onClick={() => navigate('/')}>Back to Home</Button>
        </div>
      </Layout>
    );
  }

  const title = live.title_en;
  const content = live.content_en;
  const sanitizedContent = content ? DOMPurify.sanitize(content) : '';

  const jsonLd = {
    '@context': 'https://schema.org',
    '@type': 'WebPage',
    name: title,
    url: `${getPublicOrigin()}/page/${slug}`,
  };

  return (
    <Layout>
      <SEOHead
        title={live.meta_title_en || title}
        description={live.meta_description_en || `${title} — ChinaStoreBD`}
        canonicalPath={`/page/${slug}`}
        jsonLd={jsonLd}
      />
      <BreadcrumbSchema
        items={[
          { name: 'Home', path: '/' },
          { name: title, path: `/page/${slug}` },
        ]}
      />
      <div className="container mx-auto px-4 sm:px-6 lg:px-8 py-8 max-w-4xl">

        <h1 className="mb-6 text-2xl font-bold md:text-3xl">{title}</h1>
        
        <div 
          className="rd-prose rich-description max-w-none"
          dangerouslySetInnerHTML={{ __html: sanitizedContent }}
        />
      </div>
    </Layout>
  );
};

export default Page;
