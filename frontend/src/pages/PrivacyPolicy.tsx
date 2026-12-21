import { useState } from 'react';
import Layout from '@/components/layout/Layout';
import SEOHead from '@/components/common/SEOHead';
import BreadcrumbSchema from '@/components/common/BreadcrumbSchema';
import { useStaticPage } from '@/hooks/useStaticPages';
import { useSiteInfo } from '@/hooks/useSettings';
import { Card, CardContent } from '@/components/ui/card';
import { Skeleton } from '@/components/ui/skeleton';
import { Lock, Eye, Shield, Cookie, Database, UserCheck, Bell, FileText } from 'lucide-react';
import { Button } from '@/components/ui/button';
import DOMPurify from 'dompurify';

type Lang = 'bn' | 'en';

const content_i18n = {
  bn: {
    heroSubtitle: 'আপনার গোপনীয়তা আমাদের কাছে সর্বোচ্চ গুরুত্বপূর্ণ',
    defaultTitle: 'গোপনীয়তা নীতি',
    lastUpdated: 'সর্বশেষ আপডেট',
    highlights: [
      { icon: Lock, title: 'ডেটা এনক্রিপশন', desc: 'সব তথ্য SSL এনক্রিপশনে সুরক্ষিত' },
      { icon: Eye, title: 'স্বচ্ছতা', desc: 'কী তথ্য সংগ্রহ হয় তা স্পষ্টভাবে জানানো হয়' },
      { icon: Shield, title: 'তৃতীয় পক্ষ নয়', desc: 'আপনার তথ্য কখনো বিক্রি করা হয় না' },
      { icon: Cookie, title: 'কুকি নিয়ন্ত্রণ', desc: 'ব্রাউজিং ও অনুমোদিত বিজ্ঞাপনে কুকি ব্যবহৃত হয়' },
    ],
    sections: [
      {
        icon: Database, title: 'তথ্য সংগ্রহ',
        items: [
          'অর্ডার প্রক্রিয়ার জন্য নাম, ফোন নম্বর ও ঠিকানা সংগ্রহ করা হয়',
          'ওয়েবসাইট ব্রাউজিং উন্নত করতে কুকিজ ব্যবহার করা হয়',
          'পেমেন্ট সম্পর্কিত তথ্য নিরাপদভাবে প্রক্রিয়া করা হয়',
        ],
      },
      {
        icon: Shield, title: 'তথ্য সুরক্ষা',
        items: [
          'আপনার ব্যক্তিগত তথ্য এনক্রিপ্ট করে সংরক্ষণ করা হয়',
          'অননুমোদিত অ্যাক্সেস প্রতিরোধে উন্নত নিরাপত্তা ব্যবস্থা',
          'নিয়মিত সিকিউরিটি অডিট পরিচালনা করা হয়',
        ],
      },
      {
        icon: UserCheck, title: 'আপনার অধিকার',
        items: [
          'যেকোনো সময় আপনার তথ্য দেখা ও আপডেট করতে পারবেন',
          'তথ্য মুছে ফেলার অনুরোধ করতে পারবেন',
          'মার্কেটিং যোগাযোগ থেকে আনসাবস্ক্রাইব করতে পারবেন',
        ],
      },
      {
        icon: Bell, title: 'যোগাযোগ ও বিজ্ঞপ্তি',
        items: [
          'অর্ডার আপডেট SMS এর মাধ্যমে পাঠানো হয়',
          'প্রমোশনাল মেসেজ শুধু আপনার অনুমতিতে পাঠানো হয়',
          'গোপনীয়তা নীতি পরিবর্তনের বিজ্ঞপ্তি দেওয়া হয়',
        ],
      },
    ],
  },
  en: {
    heroSubtitle: 'Your privacy is our highest priority',
    defaultTitle: 'Privacy Policy',
    lastUpdated: 'Last updated',
    highlights: [
      { icon: Lock, title: 'Data Encryption', desc: 'All data is secured with SSL encryption' },
      { icon: Eye, title: 'Transparency', desc: 'We clearly disclose what data we collect' },
      { icon: Shield, title: 'No Third-Party Sales', desc: 'Your data is never sold to third parties' },
      { icon: Cookie, title: 'Cookie Control', desc: 'Cookies support browsing and permitted advertising' },
    ],
    sections: [
      {
        icon: Database, title: 'Data Collection',
        items: [
          'We collect name, phone number, and address for order processing',
          'Cookies are used to improve your browsing experience',
          'Payment information is processed securely',
        ],
      },
      {
        icon: Shield, title: 'Data Protection',
        items: [
          'Your personal data is stored with encryption',
          'Advanced security measures to prevent unauthorized access',
          'Regular security audits are conducted',
        ],
      },
      {
        icon: UserCheck, title: 'Your Rights',
        items: [
          'You can view and update your data at any time',
          'You can request deletion of your data',
          'You can unsubscribe from marketing communications',
        ],
      },
      {
        icon: Bell, title: 'Communications & Notifications',
        items: [
          'Order updates are sent via SMS',
          'Promotional messages are sent only with your consent',
          'You will be notified of privacy policy changes',
        ],
      },
    ],
  },
};

const PrivacyPolicy = () => {
  const [lang, setLang] = useState<Lang>('bn');
  const { data: page, isLoading } = useStaticPage('privacy-policy');
  const { data: siteInfo } = useSiteInfo();
  const siteName = siteInfo?.name_en || 'ChinaStoreBD';
  const t = content_i18n[lang];
  const title = page?.title_en || t.defaultTitle;
  const content = page?.content_en ? DOMPurify.sanitize(page.content_en) : '';

  if (isLoading) {
    return (
      <Layout>
        <div className="container mx-auto px-4 sm:px-6 lg:px-8 py-12 space-y-6">
          <Skeleton className="h-48 w-full rounded-2xl" />
          <Skeleton className="h-64 w-full" />
        </div>
      </Layout>
    );
  }

  return (
    <Layout>
      <SEOHead
        title={`${page?.meta_title_en || 'Privacy Policy'} - ${siteName}`}
        description={page?.meta_description_en || `Privacy policy for ${siteName}`}
        canonicalPath="/page/privacy-policy"
      />
      <BreadcrumbSchema
        items={[
          { name: 'Home', path: '/' },
          { name: 'Privacy Policy', path: '/page/privacy-policy' },
        ]}
      />

      {/* Hero */}
      <div className="bg-gradient-to-br from-secondary via-secondary/95 to-secondary/90 text-secondary-foreground">
        <div className="container mx-auto px-4 sm:px-6 lg:px-8 py-16 md:py-24 text-center max-w-3xl">
          <div className="inline-flex items-center justify-center w-16 h-16 rounded-2xl bg-primary/20 mb-6">
            <Lock className="w-8 h-8 text-primary" />
          </div>
          <h1 className="text-3xl md:text-5xl font-bold mb-4">{title}</h1>
          <p className="text-secondary-foreground/70 text-lg">{t.heroSubtitle}</p>
        </div>
      </div>

      <div className="container mx-auto px-4 sm:px-6 lg:px-8 py-10 md:py-16 space-y-14 max-w-5xl">
        {/* Language Toggle */}
        <div className="flex justify-center gap-2">
          <Button variant={lang === 'bn' ? 'default' : 'outline'} size="sm" onClick={() => setLang('bn')}>বাংলা</Button>
          <Button variant={lang === 'en' ? 'default' : 'outline'} size="sm" onClick={() => setLang('en')}>English</Button>
        </div>

        {/* Highlight Cards */}
        <div className="grid grid-cols-2 lg:grid-cols-4 gap-4">
          {t.highlights.map((h) => (
            <Card key={h.title} className="border-none shadow-sm hover:shadow-md transition-shadow">
              <CardContent className="p-5 text-center space-y-3">
                <div className="w-12 h-12 mx-auto rounded-xl bg-primary/10 flex items-center justify-center">
                  <h.icon className="w-6 h-6 text-primary" />
                </div>
                <h3 className="font-semibold text-foreground text-sm">{h.title}</h3>
                <p className="text-muted-foreground text-xs leading-relaxed">{h.desc}</p>
              </CardContent>
            </Card>
          ))}
        </div>

        {/* DB Content */}
        <section className="space-y-4" aria-labelledby="advertising-data">
          <h2 id="advertising-data" className="text-xl font-semibold">Advertising and visitor analytics</h2>
          <p className="text-sm text-muted-foreground">We share permitted browsing, checkout and order data with Meta for advertising measurement and personalization. This includes browser and click identifiers, IP address, browser information and hashed phone, name, city, division, country and customer identifiers when available. For visitors verified to be in Bangladesh, matching follows the site's advertising permission and is allowed by default unless refused. Advertising and matching refusals, Global Privacy Control, Do Not Track and regional restrictions are respected. Unknown locations and EU/EEA, UK, Switzerland and Canada retain the existing permission safeguards. Advertising never determines whether an order, delivery or transactional SMS can be processed.</p>
          <p className="text-sm text-muted-foreground">Meta's browser and click cookies may be retained for up to 90 days; returning-customer matching hashes may be retained in this browser for up to 180 days. Hashing does not make personal data anonymous. Account sign-in stores a session in your browser; order contact and delivery details are processed on our own server, our delivery providers and our transactional SMS provider. Product videos may connect to YouTube or Vimeo when played. You can change your advertising preferences or request assistance through our <a href="/privacy/advertising" className="underline">advertising privacy page</a>.</p>
                  <p className="text-sm text-muted-foreground">Visitor analytics: with your Analytics permission we use Microsoft Clarity to understand how the store is used — pages visited, clicks, scrolling, device and approximate region, shown to us as statistics, heatmaps and session replays. Form fields such as name, phone and address are masked and not recorded, and admin pages are never recorded. Clarity uses first- and third-party cookies. See the <a href="https://privacy.microsoft.com/privacystatement" className="underline" rel="noreferrer">Microsoft Privacy Statement</a> for how Microsoft handles this data. You can turn Analytics off in the advertising preferences below.</p>
        </section>
        {content && (
          <Card className="border-none shadow-sm">
            <CardContent className="p-6 md:p-10">
              <div className="prose prose-lg dark:prose-invert max-w-none" dangerouslySetInnerHTML={{ __html: content }} />
            </CardContent>
          </Card>
        )}

        {/* Detailed Sections */}
        <div className="grid md:grid-cols-2 gap-6">
          {t.sections.map((section) => (
            <Card key={section.title} className="border-none shadow-sm">
              <CardContent className="p-6 space-y-4">
                <div className="flex items-center gap-3">
                  <div className="w-10 h-10 rounded-lg bg-primary/10 flex items-center justify-center shrink-0">
                    <section.icon className="w-5 h-5 text-primary" />
                  </div>
                  <h3 className="font-bold text-foreground text-lg">{section.title}</h3>
                </div>
                <ul className="space-y-2.5">
                  {section.items.map((item, i) => (
                    <li key={i} className="flex items-start gap-2.5 text-sm text-muted-foreground">
                      <FileText className="w-4 h-4 text-primary/60 mt-0.5 shrink-0" />
                      <span>{item}</span>
                    </li>
                  ))}
                </ul>
              </CardContent>
            </Card>
          ))}
        </div>

        <p className="text-center text-xs text-muted-foreground">
          {t.lastUpdated}: {page?.updated_at ? new Date(page.updated_at).toLocaleDateString(lang === 'bn' ? 'bn-BD' : 'en-US') : '2025'}
        </p>
      </div>
    </Layout>
  );
};

export default PrivacyPolicy;
