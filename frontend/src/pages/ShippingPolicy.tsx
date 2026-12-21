import { useState } from 'react';
import Layout from '@/components/layout/Layout';
import SEOHead from '@/components/common/SEOHead';
import BreadcrumbSchema from '@/components/common/BreadcrumbSchema';
import { useStaticPage } from '@/hooks/useStaticPages';
import { useSiteInfo } from '@/hooks/useSettings';
import { Card, CardContent } from '@/components/ui/card';
import { Skeleton } from '@/components/ui/skeleton';
import { Button } from '@/components/ui/button';
import { Truck, MapPin, Package, CreditCard, Clock, CheckCircle, AlertCircle } from 'lucide-react';
import DOMPurify from 'dompurify';

type Lang = 'bn' | 'en';

const content_i18n = {
  bn: {
    heroSubtitle: 'দ্রুত ও নির্ভরযোগ্য ডেলিভারি সারা বাংলাদেশে',
    defaultTitle: 'শিপিং নীতি',
    lastUpdated: 'সর্বশেষ আপডেট',
    zonesTitle: 'ডেলিভারি জোন ও চার্জ',
    faqTitle: 'সচরাচর জিজ্ঞাসা',
    steps: [
      { icon: Package, title: 'অর্ডার প্লেস', desc: 'অর্ডার কনফার্মেশন SMS পাবেন' },
      { icon: CheckCircle, title: 'প্যাকিং', desc: 'যত্ন সহকারে প্যাক করা হয়' },
      { icon: Truck, title: 'শিপিং', desc: 'কুরিয়ারে হস্তান্তর করা হয়' },
      { icon: MapPin, title: 'ডেলিভারি', desc: 'আপনার দরজায় পৌঁছে যাবে' },
    ],
    zones: [
      { zone: 'ঢাকা সিটির ভেতরে', time: '১-২ কর্মদিবস', cost: '৬০-৮০ টাকা', color: 'bg-green-500' },
      { zone: 'ঢাকার বাইরে (জেলা শহর)', time: '২-৩ কর্মদিবস', cost: '১২০-১৫০ টাকা', color: 'bg-blue-500' },
      { zone: 'প্রত্যন্ত এলাকা', time: '৩-৫ কর্মদিবস', cost: '১৫০-২০০ টাকা', color: 'bg-amber-500' },
    ],
    faqs: [
      { q: 'ডেলিভারি চার্জ কত?', a: 'ঢাকার ভেতরে ৬০-৮০ টাকা এবং ঢাকার বাইরে ১২০-২০০ টাকা।' },
      { q: 'ক্যাশ অন ডেলিভারি আছে?', a: 'হ্যাঁ, সারা বাংলাদেশে ক্যাশ অন ডেলিভারি সুবিধা পাবেন। bKash ও Nagad এও পেমেন্ট করতে পারবেন।' },
      { q: 'অর্ডার ট্র্যাক করতে পারবো?', a: 'হ্যাঁ, অর্ডার কনফার্ম হলে ট্র্যাকিং নম্বর SMS এ পাঠানো হবে।' },
      { q: 'ডেলিভারি টাইম কতদিন?', a: 'ঢাকায় ১-২ দিন এবং ঢাকার বাইরে ২-৫ কর্মদিবস সময় লাগে।' },
    ],
  },
  en: {
    heroSubtitle: 'Fast & reliable delivery across Bangladesh',
    defaultTitle: 'Shipping Policy',
    lastUpdated: 'Last updated',
    zonesTitle: 'Delivery Zones & Charges',
    faqTitle: 'Frequently Asked Questions',
    steps: [
      { icon: Package, title: 'Place Order', desc: 'You will receive an order confirmation SMS' },
      { icon: CheckCircle, title: 'Packing', desc: 'Your order is carefully packed' },
      { icon: Truck, title: 'Shipping', desc: 'Handed over to the courier' },
      { icon: MapPin, title: 'Delivery', desc: 'Delivered to your doorstep' },
    ],
    zones: [
      { zone: 'Inside Dhaka City', time: '1-2 business days', cost: '60-80 BDT', color: 'bg-green-500' },
      { zone: 'Outside Dhaka (District cities)', time: '2-3 business days', cost: '120-150 BDT', color: 'bg-blue-500' },
      { zone: 'Remote Areas', time: '3-5 business days', cost: '150-200 BDT', color: 'bg-amber-500' },
    ],
    faqs: [
      { q: 'What is the delivery charge?', a: 'Inside Dhaka: 60-80 BDT. Outside Dhaka: 120-200 BDT.' },
      { q: 'Is Cash on Delivery available?', a: 'Yes, COD is available nationwide. You can also pay via bKash and Nagad.' },
      { q: 'Can I track my order?', a: 'Yes, once your order is confirmed, a tracking number will be sent via SMS.' },
      { q: 'How long does delivery take?', a: 'Dhaka: 1-2 days. Outside Dhaka: 2-5 business days.' },
    ],
  },
};

const ShippingPolicy = () => {
  const [lang, setLang] = useState<Lang>('bn');
  const { data: page, isLoading } = useStaticPage('shipping-policy');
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
        title={`${page?.meta_title_en || 'Shipping Policy'} - ${siteName}`}
        description={page?.meta_description_en || `Shipping policy for ${siteName}`}
        canonicalPath="/page/shipping-policy"
      />
      <BreadcrumbSchema
        items={[
          { name: 'Home', path: '/' },
          { name: 'Shipping Policy', path: '/page/shipping-policy' },
        ]}
      />

      {/* Hero */}
      <div className="bg-gradient-to-br from-secondary via-secondary/95 to-secondary/90 text-secondary-foreground">
        <div className="container mx-auto px-4 sm:px-6 lg:px-8 py-16 md:py-24 text-center max-w-3xl">
          <div className="inline-flex items-center justify-center w-16 h-16 rounded-2xl bg-primary/20 mb-6">
            <Truck className="w-8 h-8 text-primary" />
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

        {/* Delivery Steps */}
        <div className="grid grid-cols-2 lg:grid-cols-4 gap-4">
          {t.steps.map((step, i) => (
            <Card key={step.title} className="border-none shadow-sm relative overflow-hidden">
              <CardContent className="p-5 text-center space-y-3">
                <div className="absolute top-3 right-3 text-4xl font-black text-muted/20">{i + 1}</div>
                <div className="w-12 h-12 mx-auto rounded-xl bg-primary/10 flex items-center justify-center">
                  <step.icon className="w-6 h-6 text-primary" />
                </div>
                <h3 className="font-semibold text-foreground text-sm">{step.title}</h3>
                <p className="text-muted-foreground text-xs">{step.desc}</p>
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

        {/* Shipping Zones */}
        <section>
          <h2 className="text-2xl font-bold text-center mb-8 text-foreground">{t.zonesTitle}</h2>
          <div className="grid gap-4">
            {t.zones.map((z) => (
              <Card key={z.zone} className="border-none shadow-sm">
                <CardContent className="p-5 flex flex-col sm:flex-row items-start sm:items-center gap-4">
                  <div className={`w-3 h-3 rounded-full ${z.color} shrink-0 mt-1 sm:mt-0`} />
                  <div className="flex-1">
                    <h3 className="font-semibold text-foreground">{z.zone}</h3>
                    <p className="text-sm text-muted-foreground flex items-center gap-4 mt-1">
                      <span className="flex items-center gap-1"><Clock className="w-3.5 h-3.5" /> {z.time}</span>
                      <span className="flex items-center gap-1"><CreditCard className="w-3.5 h-3.5" /> {z.cost}</span>
                    </p>
                  </div>
                </CardContent>
              </Card>
            ))}
          </div>
        </section>

        {/* FAQ */}
        <section>
          <h2 className="text-2xl font-bold text-center mb-8 text-foreground">{t.faqTitle}</h2>
          <div className="grid md:grid-cols-2 gap-4">
            {t.faqs.map((faq) => (
              <Card key={faq.q} className="border-none shadow-sm">
                <CardContent className="p-5 space-y-2">
                  <h3 className="font-semibold text-foreground flex items-start gap-2">
                    <AlertCircle className="w-4 h-4 text-primary mt-0.5 shrink-0" />
                    {faq.q}
                  </h3>
                  <p className="text-sm text-muted-foreground pl-6">{faq.a}</p>
                </CardContent>
              </Card>
            ))}
          </div>
        </section>

        <p className="text-center text-xs text-muted-foreground">
          {t.lastUpdated}: {page?.updated_at ? new Date(page.updated_at).toLocaleDateString(lang === 'bn' ? 'bn-BD' : 'en-US') : '2025'}
        </p>
      </div>
    </Layout>
  );
};

export default ShippingPolicy;
