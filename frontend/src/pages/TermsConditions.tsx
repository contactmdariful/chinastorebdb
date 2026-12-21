import { useState } from 'react';
import Layout from '@/components/layout/Layout';
import SEOHead from '@/components/common/SEOHead';
import BreadcrumbSchema from '@/components/common/BreadcrumbSchema';
import { useStaticPage } from '@/hooks/useStaticPages';
import { useSiteInfo } from '@/hooks/useSettings';
import { Card, CardContent } from '@/components/ui/card';
import { Skeleton } from '@/components/ui/skeleton';
import { Button } from '@/components/ui/button';
import { FileText, ShoppingCart, Scale, AlertTriangle, CreditCard, Truck, Ban, Shield } from 'lucide-react';
import DOMPurify from 'dompurify';

type Lang = 'bn' | 'en';

const content_i18n = {
  bn: {
    heroSubtitle: 'আমাদের সেবা ব্যবহারের শর্তাবলী সম্পর্কে জানুন',
    defaultTitle: 'শর্তাবলী',
    lastUpdated: 'সর্বশেষ আপডেট',
    notice: 'এই ওয়েবসাইট ব্যবহার করে আপনি নিচের শর্তাবলী মেনে নিচ্ছেন। দয়া করে সাবধানে পড়ুন।',
    sections: [
      {
        icon: ShoppingCart, title: 'অর্ডার ও ক্রয়',
        items: [
          'অর্ডার প্লেস করার পর কনফার্মেশন SMS পাবেন',
          'প্রোডাক্টের দাম পূর্ব ঘোষণা ছাড়াই পরিবর্তন হতে পারে',
          'স্টক শেষ হলে অর্ডার বাতিল হতে পারে এবং রিফান্ড দেওয়া হবে',
          'একই প্রোডাক্ট বারবার বাতিল করলে অর্ডার সীমাবদ্ধ হতে পারে',
        ],
      },
      {
        icon: CreditCard, title: 'পেমেন্ট',
        items: [
          'ক্যাশ অন ডেলিভারি ও অনলাইন পেমেন্ট গ্রহণযোগ্য',
          'অগ্রিম পেমেন্ট bKash বা Nagad এ করা যাবে',
          'পেমেন্ট সংক্রান্ত বিরোধে ৪৮ ঘণ্টার মধ্যে সমাধান করা হবে',
        ],
      },
      {
        icon: Truck, title: 'ডেলিভারি',
        items: [
          'ডেলিভারি সময় আনুমানিক এবং গ্যারান্টিযুক্ত নয়',
          'প্রাকৃতিক দুর্যোগ বা জরুরি অবস্থায় ডেলিভারি বিলম্ব হতে পারে',
          'ভুল ঠিকানায় ডেলিভারি হলে অতিরিক্ত চার্জ প্রযোজ্য',
        ],
      },
      {
        icon: Ban, title: 'নিষিদ্ধ কার্যকলাপ',
        items: [
          'প্রতারণামূলক অর্ডার প্লেস করা',
          'ওয়েবসাইটের কোনো অংশ অননুমোদিতভাবে কপি করা',
          'অন্যের তথ্য ব্যবহার করে অর্ডার করা',
          'ফেক রিভিউ বা রেটিং দেওয়া',
        ],
      },
      {
        icon: Scale, title: 'আইনি দিক',
        items: [
          'এই ওয়েবসাইটের সকল কন্টেন্ট কপিরাইট দ্বারা সুরক্ষিত',
          'বিরোধ নিষ্পত্তি বাংলাদেশের আইন অনুযায়ী হবে',
          'শর্তাবলী পূর্ব ঘোষণা ছাড়াই পরিবর্তন হতে পারে',
        ],
      },
      {
        icon: Shield, title: 'দায়বদ্ধতা',
        items: [
          'প্রোডাক্ট ব্যবহারজনিত ক্ষতির জন্য আমরা দায়ী নই',
          'ওয়েবসাইটে প্রদর্শিত রঙ ডিভাইসভেদে ভিন্ন হতে পারে',
          'তৃতীয় পক্ষের লিংকের জন্য আমরা দায়ী নই',
        ],
      },
    ],
  },
  en: {
    heroSubtitle: 'Learn about the terms of using our services',
    defaultTitle: 'Terms & Conditions',
    lastUpdated: 'Last updated',
    notice: 'By using this website, you agree to the following terms and conditions. Please read them carefully.',
    sections: [
      {
        icon: ShoppingCart, title: 'Orders & Purchases',
        items: [
          'You will receive a confirmation SMS after placing an order',
          'Product prices may change without prior notice',
          'Orders may be cancelled if out of stock, with a full refund',
          'Repeated cancellations of the same product may lead to order restrictions',
        ],
      },
      {
        icon: CreditCard, title: 'Payment',
        items: [
          'Cash on Delivery and online payments are accepted',
          'Advance payment can be made via bKash or Nagad',
          'Payment disputes will be resolved within 48 hours',
        ],
      },
      {
        icon: Truck, title: 'Delivery',
        items: [
          'Delivery times are estimated and not guaranteed',
          'Delivery may be delayed due to natural disasters or emergencies',
          'Additional charges may apply for incorrect addresses',
        ],
      },
      {
        icon: Ban, title: 'Prohibited Activities',
        items: [
          'Placing fraudulent orders',
          'Unauthorized copying of any part of the website',
          'Placing orders using someone else\'s information',
          'Posting fake reviews or ratings',
        ],
      },
      {
        icon: Scale, title: 'Legal',
        items: [
          'All content on this website is protected by copyright',
          'Disputes will be settled under the laws of Bangladesh',
          'Terms and conditions may change without prior notice',
        ],
      },
      {
        icon: Shield, title: 'Liability',
        items: [
          'We are not responsible for damage caused by product usage',
          'Colors displayed on the website may vary by device',
          'We are not responsible for third-party links',
        ],
      },
    ],
  },
};

const TermsConditions = () => {
  const [lang, setLang] = useState<Lang>('bn');
  const { data: page, isLoading } = useStaticPage('terms-conditions');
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
        title={`${page?.meta_title_en || 'Terms & Conditions'} - ${siteName}`}
        description={page?.meta_description_en || `Terms and conditions for ${siteName}`}
        canonicalPath="/page/terms-conditions"
      />
      <BreadcrumbSchema
        items={[
          { name: 'Home', path: '/' },
          { name: 'Terms & Conditions', path: '/page/terms-conditions' },
        ]}
      />

      {/* Hero */}
      <div className="bg-gradient-to-br from-secondary via-secondary/95 to-secondary/90 text-secondary-foreground">
        <div className="container mx-auto px-4 sm:px-6 lg:px-8 py-16 md:py-24 text-center max-w-3xl">
          <div className="inline-flex items-center justify-center w-16 h-16 rounded-2xl bg-primary/20 mb-6">
            <FileText className="w-8 h-8 text-primary" />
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

        {/* Important Notice */}
        <Card className="border-none shadow-sm bg-primary/5">
          <CardContent className="p-5 flex items-start gap-3">
            <AlertTriangle className="w-5 h-5 text-primary mt-0.5 shrink-0" />
            <p className="text-sm text-foreground">{t.notice}</p>
          </CardContent>
        </Card>

        {/* DB Content */}
        {content && (
          <Card className="border-none shadow-sm">
            <CardContent className="p-6 md:p-10">
              <div className="prose prose-lg dark:prose-invert max-w-none" dangerouslySetInnerHTML={{ __html: content }} />
            </CardContent>
          </Card>
        )}

        {/* Terms Sections */}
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

export default TermsConditions;
