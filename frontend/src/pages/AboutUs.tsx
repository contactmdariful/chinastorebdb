import Layout from '@/components/layout/Layout';
import SEOHead from '@/components/common/SEOHead';
import BreadcrumbSchema from '@/components/common/BreadcrumbSchema';
import { useStaticPage } from '@/hooks/useStaticPages';
import { useFooterSettings } from '@/hooks/useFooterSettings';
import { useSiteInfo } from '@/hooks/useSettings';
import { Card, CardContent } from '@/components/ui/card';
import { Skeleton } from '@/components/ui/skeleton';
import { Phone, Mail, MapPin, ShieldCheck, Truck, Headphones, CreditCard } from 'lucide-react';
import DOMPurify from 'dompurify';

const features = [
  {
    icon: ShieldCheck,
    title: 'Trusted Quality',
    description: 'We ensure every product meets the highest quality standards before reaching you.',
  },
  {
    icon: Truck,
    title: 'Fast Delivery',
    description: 'Quick and reliable delivery across Bangladesh with real-time tracking.',
  },
  {
    icon: Headphones,
    title: '24/7 Support',
    description: 'Our dedicated support team is always ready to help you anytime.',
  },
  {
    icon: CreditCard,
    title: 'Secure Payment',
    description: 'Multiple secure payment options including COD, bKash, and Nagad.',
  },
];

const AboutUs = () => {
  const { data: page, isLoading } = useStaticPage('about-us');
  const { data: footerSettings } = useFooterSettings();
  const { data: siteInfo } = useSiteInfo();

  const siteName = siteInfo?.name_en || 'ChinaStoreBD';
  const title = page?.title_en || 'About Us';
  const content = page?.content_en ? DOMPurify.sanitize(page.content_en) : '';

  if (isLoading) {
    return (
      <Layout>
        <div className="container mx-auto px-4 sm:px-6 lg:px-8 py-8 space-y-6">
          <Skeleton className="h-48 w-full rounded-2xl" />
          <Skeleton className="h-64 w-full" />
          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
            {[1, 2, 3, 4].map(i => <Skeleton key={i} className="h-40" />)}
          </div>
        </div>
      </Layout>
    );
  }

  return (
    <Layout>
      <SEOHead
        title={`${page?.meta_title_en || title} - ${siteName}`}
        description={page?.meta_description_en || `Learn more about ${siteName}`}
        canonicalPath="/page/about-us"
      />
      <BreadcrumbSchema
        items={[
          { name: 'Home', path: '/' },
          { name: 'About Us', path: '/page/about-us' },
        ]}
      />

      {/* Hero Section */}
      <section className="page-hero">
        <div className="container mx-auto px-4 sm:px-6 lg:px-8 text-center max-w-3xl">
          <h1 className="text-3xl md:text-4xl lg:text-5xl font-bold mb-4">
            {title}
          </h1>
          <p className="text-base md:text-lg">
            Your trusted destination for quality tech products in Bangladesh
          </p>
        </div>
      </section>

      <div className="container mx-auto px-4 sm:px-6 lg:px-8 py-8 md:py-12 space-y-12 max-w-5xl">
        {/* About Content */}
        {content && (
          <Card className="overflow-hidden">
            <CardContent className="p-6 md:p-10">
              <div
                className="prose prose-lg dark:prose-invert max-w-none"
                dangerouslySetInnerHTML={{ __html: content }}
              />
            </CardContent>
          </Card>
        )}

        {/* Why Choose Us */}
        <section>
          <h2 className="text-2xl md:text-3xl font-bold text-center mb-8 text-foreground">
            Why Choose Us
          </h2>
          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4 md:gap-6">
            {features.map((feature) => (
              <Card key={feature.title} className="text-center hover:shadow-lg transition-shadow">
                <CardContent className="p-6 flex flex-col items-center gap-3">
                  <div className="w-14 h-14 rounded-full bg-secondary/10 flex items-center justify-center">
                    <feature.icon className="w-7 h-7 text-primary" />
                  </div>
                  <h3 className="font-semibold text-foreground text-lg">{feature.title}</h3>
                  <p className="text-muted-foreground text-sm leading-relaxed">{feature.description}</p>
                </CardContent>
              </Card>
            ))}
          </div>
        </section>

        {/* Contact Info */}
        {(footerSettings?.contact_phone || footerSettings?.contact_email || footerSettings?.contact_address) && (
          <section>
            <h2 className="text-2xl md:text-3xl font-bold text-center mb-8 text-foreground">
              Get in Touch
            </h2>
            <div className="grid grid-cols-1 sm:grid-cols-3 gap-4 md:gap-6">
              {footerSettings.contact_phone && (
                <Card className="text-center hover:shadow-lg transition-shadow">
                  <CardContent className="p-6 flex flex-col items-center gap-3">
                    <div className="w-12 h-12 rounded-full bg-primary/10 flex items-center justify-center">
                      <Phone className="w-6 h-6 text-primary" />
                    </div>
                    <h3 className="font-semibold text-foreground">Phone</h3>
                    <a href={`tel:${footerSettings.contact_phone}`} className="text-primary hover:underline text-sm">
                      {footerSettings.contact_phone}
                    </a>
                  </CardContent>
                </Card>
              )}
              {footerSettings.contact_email && (
                <Card className="text-center hover:shadow-lg transition-shadow">
                  <CardContent className="p-6 flex flex-col items-center gap-3">
                    <div className="w-12 h-12 rounded-full bg-primary/10 flex items-center justify-center">
                      <Mail className="w-6 h-6 text-primary" />
                    </div>
                    <h3 className="font-semibold text-foreground">Email</h3>
                    <a href={`mailto:${footerSettings.contact_email}`} className="text-primary hover:underline text-sm break-all">
                      {footerSettings.contact_email}
                    </a>
                  </CardContent>
                </Card>
              )}
              {footerSettings.contact_address && (
                <Card className="text-center hover:shadow-lg transition-shadow">
                  <CardContent className="p-6 flex flex-col items-center gap-3">
                    <div className="w-12 h-12 rounded-full bg-primary/10 flex items-center justify-center">
                      <MapPin className="w-6 h-6 text-primary" />
                    </div>
                    <h3 className="font-semibold text-foreground">Address</h3>
                    <p className="text-muted-foreground text-sm">{footerSettings.contact_address}</p>
                  </CardContent>
                </Card>
              )}
            </div>
          </section>
        )}
      </div>
    </Layout>
  );
};

export default AboutUs;
