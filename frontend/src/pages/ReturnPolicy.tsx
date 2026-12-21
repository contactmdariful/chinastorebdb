import { useState } from 'react';
import Layout from '@/components/layout/Layout';
import SEOHead from '@/components/common/SEOHead';
import BreadcrumbSchema from '@/components/common/BreadcrumbSchema';
import { useStaticPage } from '@/hooks/useStaticPages';
import { useSiteInfo } from '@/hooks/useSettings';
import { Card, CardContent } from '@/components/ui/card';
import { Skeleton } from '@/components/ui/skeleton';
import { Button } from '@/components/ui/button';
import { RotateCcw, ShieldCheck, Clock, CheckCircle, XCircle } from 'lucide-react';
import DOMPurify from 'dompurify';

type Lang = 'bn' | 'en';

const content_i18n = {
  bn: {
    heroSubtitle: 'ঝামেলামুক্ত রিটার্ন ও দ্রুত রিফান্ড',
    defaultTitle: 'রিটার্ন ও রিফান্ড নীতি',
    lastUpdated: 'সর্বশেষ আপডেট',
    processTitle: 'রিটার্ন প্রক্রিয়া',
    eligibleTitle: 'রিটার্নযোগ্য',
    notEligibleTitle: 'রিটার্নযোগ্য নয়',
    stats: [
      { icon: Clock, label: '৭ দিন', sub: 'রিটার্ন সময়সীমা' },
      { icon: ShieldCheck, label: '১০০%', sub: 'মানের গ্যারান্টি' },
      { icon: RotateCcw, label: '৩-৫ দিন', sub: 'রিফান্ড সময়' },
    ],
    steps: [
      { step: '১', title: 'যোগাযোগ করুন', desc: 'ডেলিভারির ৭ দিনের মধ্যে আমাদের WhatsApp বা ফোনে জানান' },
      { step: '২', title: 'পণ্য পাঠান', desc: 'অরিজিনাল প্যাকেজিংসহ পণ্যটি আমাদের কাছে পাঠান' },
      { step: '৩', title: 'যাচাই', desc: 'আমরা পণ্যটি পরীক্ষা করে ৪৮ ঘণ্টার মধ্যে জানাবো' },
      { step: '৪', title: 'রিফান্ড/এক্সচেঞ্জ', desc: '৩-৫ কর্মদিবসের মধ্যে রিফান্ড বা রিপ্লেসমেন্ট' },
    ],
    eligible: [
      'ত্রুটিপূর্ণ বা ক্ষতিগ্রস্ত পণ্য',
      'ভুল পণ্য ডেলিভারি হলে',
      'ওয়েবসাইটের বর্ণনার সাথে না মিললে',
      'সাইজ সমস্যা (পোশাকের ক্ষেত্রে)',
    ],
    notEligible: [
      'ব্যবহৃত বা ধোয়া পণ্য',
      'ট্যাগ ছেঁড়া বা প্যাকেজিং নষ্ট হলে',
      'অর্ডারের ৭ দিন পরে রিটার্ন অনুরোধ',
      'ব্যক্তিগত স্বাস্থ্যবিধি পণ্য (অন্তর্বাস ইত্যাদি)',
    ],
  },
  en: {
    heroSubtitle: 'Hassle-free returns & quick refunds',
    defaultTitle: 'Return & Refund Policy',
    lastUpdated: 'Last updated',
    processTitle: 'Return Process',
    eligibleTitle: 'Eligible for Return',
    notEligibleTitle: 'Not Eligible for Return',
    stats: [
      { icon: Clock, label: '7 Days', sub: 'Return window' },
      { icon: ShieldCheck, label: '100%', sub: 'Quality guarantee' },
      { icon: RotateCcw, label: '3-5 Days', sub: 'Refund time' },
    ],
    steps: [
      { step: '1', title: 'Contact Us', desc: 'Reach out via WhatsApp or phone within 7 days of delivery' },
      { step: '2', title: 'Send Product', desc: 'Send the product back in its original packaging' },
      { step: '3', title: 'Inspection', desc: 'We will inspect the product and respond within 48 hours' },
      { step: '4', title: 'Refund/Exchange', desc: 'Refund or replacement within 3-5 business days' },
    ],
    eligible: [
      'Defective or damaged products',
      'Wrong product delivered',
      'Product does not match website description',
      'Size issues (for clothing)',
    ],
    notEligible: [
      'Used or washed products',
      'Tags removed or packaging damaged',
      'Return request after 7 days of order',
      'Personal hygiene products (undergarments, etc.)',
    ],
  },
};

const ReturnPolicy = () => {
  const [lang, setLang] = useState<Lang>('bn');
  const { data: page, isLoading } = useStaticPage('return-policy');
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
        title={`${page?.meta_title_en || 'Return Policy'} - ${siteName}`}
        description={page?.meta_description_en || `Return and refund policy for ${siteName}`}
        canonicalPath="/page/return-policy"
      />
      <BreadcrumbSchema
        items={[
          { name: 'Home', path: '/' },
          { name: 'Return Policy', path: '/page/return-policy' },
        ]}
      />

      {/* Hero */}
      <div className="bg-gradient-to-br from-secondary via-secondary/95 to-secondary/90 text-secondary-foreground">
        <div className="container mx-auto px-4 sm:px-6 lg:px-8 py-16 md:py-24 text-center max-w-3xl">
          <div className="inline-flex items-center justify-center w-16 h-16 rounded-2xl bg-primary/20 mb-6">
            <RotateCcw className="w-8 h-8 text-primary" />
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

        {/* Key Stats */}
        <div className="grid grid-cols-3 gap-4">
          {t.stats.map((s) => (
            <Card key={s.label} className="border-none shadow-sm">
              <CardContent className="p-5 text-center space-y-2">
                <s.icon className="w-8 h-8 mx-auto text-primary" />
                <div className="text-2xl font-bold text-foreground">{s.label}</div>
                <p className="text-xs text-muted-foreground">{s.sub}</p>
              </CardContent>
            </Card>
          ))}
        </div>

        {/* DB Content */}
        {content && (
          <Card className="border-none shadow-sm">
            <CardContent className="p-6 md:p-10">
              <div className="prose prose-lg dark:prose-invert max-w-none" dangerouslySetInnerHTML={{ __html: content }} />
            </CardContent>
          </Card>
        )}

        {/* Return Steps */}
        <section>
          <h2 className="text-2xl font-bold text-center mb-8 text-foreground">{t.processTitle}</h2>
          <div className="grid grid-cols-2 lg:grid-cols-4 gap-4">
            {t.steps.map((s) => (
              <Card key={s.step} className="border-none shadow-sm relative overflow-hidden">
                <CardContent className="p-5 space-y-2">
                  <div className="absolute top-3 right-3 text-4xl font-black text-muted/20">{s.step}</div>
                  <h3 className="font-semibold text-foreground">{s.title}</h3>
                  <p className="text-xs text-muted-foreground leading-relaxed">{s.desc}</p>
                </CardContent>
              </Card>
            ))}
          </div>
        </section>

        {/* Eligible / Not Eligible */}
        <div className="grid md:grid-cols-2 gap-6">
          <Card className="border-none shadow-sm border-l-4 !border-l-green-500">
            <CardContent className="p-6 space-y-4">
              <h3 className="font-bold text-foreground text-lg flex items-center gap-2">
                <CheckCircle className="w-5 h-5 text-green-500" /> {t.eligibleTitle}
              </h3>
              <ul className="space-y-2.5">
                {t.eligible.map((item, i) => (
                  <li key={i} className="flex items-start gap-2.5 text-sm text-muted-foreground">
                    <CheckCircle className="w-4 h-4 text-green-500 mt-0.5 shrink-0" />
                    <span>{item}</span>
                  </li>
                ))}
              </ul>
            </CardContent>
          </Card>
          <Card className="border-none shadow-sm border-l-4 !border-l-red-500">
            <CardContent className="p-6 space-y-4">
              <h3 className="font-bold text-foreground text-lg flex items-center gap-2">
                <XCircle className="w-5 h-5 text-red-500" /> {t.notEligibleTitle}
              </h3>
              <ul className="space-y-2.5">
                {t.notEligible.map((item, i) => (
                  <li key={i} className="flex items-start gap-2.5 text-sm text-muted-foreground">
                    <XCircle className="w-4 h-4 text-red-500 mt-0.5 shrink-0" />
                    <span>{item}</span>
                  </li>
                ))}
              </ul>
            </CardContent>
          </Card>
        </div>

        <p className="text-center text-xs text-muted-foreground">
          {t.lastUpdated}: {page?.updated_at ? new Date(page.updated_at).toLocaleDateString(lang === 'bn' ? 'bn-BD' : 'en-US') : '2025'}
        </p>
      </div>
    </Layout>
  );
};

export default ReturnPolicy;
