import { Suspense, useMemo, type ReactNode } from 'react';
import * as AccordionPrimitive from '@radix-ui/react-accordion';
import { ChevronDown, HelpCircle, Package, Star, Truck } from 'lucide-react';
import { lazyWithRetry } from '@/lib/lazyWithRetry';
import { productDescription } from '@/lib/richDescription';
import { useShippingRates } from '@/hooks/useSettings';
import { usePurchaseInfo } from '@/lib/storeSettings';
import { deliveryChargeText } from './PurchasePanel';

const ProductReviews = lazyWithRetry(() => import('./ProductReviews'));

interface Props {
  productId: string;
  descriptionHtml?: string | null;
  description?: string | null;
  highlights?: string[] | null;
  specifications: Array<{ spec_key: string; spec_value: string }>;
  faqs?: { q: string; a: string }[] | null;
  freeShipping: boolean;
  reviewCount: number;
  /** Open panel ('' = all closed); the page starts on "details" and opens "reviews" from the star rating. */
  open: string;
  onOpenChange: (value: string) => void;
}

/**
 * Below the buy box: one panel open at a time (opening one closes the other), "Product Details" is open at first (tap to close); the rest start closed.
 * Everything inside comes from Admin → Products (details, benefits, specifications, questions) and
 * Settings → Delivery & Guarantee (delivery and payment). Nothing here is written by the page itself.
 */
export default function ProductInfoAccordion({ productId, descriptionHtml, description, highlights, specifications, faqs, freeShipping, reviewCount, open, onOpenChange }: Props) {
  const { data: info } = usePurchaseInfo();
  const { data: rates } = useShippingRates();
  const desc = useMemo(() => productDescription(descriptionHtml, description), [descriptionHtml, description]);
  const benefits = (highlights || []).map((h) => h.trim()).filter(Boolean);
  const questions = (faqs || []).filter((f) => f.q?.trim() && f.a?.trim());

  const charge = deliveryChargeText(freeShipping, rates);
  const days = [info?.delivery_days_dhaka && `ঢাকার ভিতরে ${info.delivery_days_dhaka}`, info?.delivery_days_outside && `ঢাকার বাইরে ${info.delivery_days_outside}`].filter(Boolean).join(', ');
  const delivery = [
    charge && { k: 'ডেলিভারি চার্জ', v: charge },
    days && { k: 'ডেলিভারির সময়', v: days },
    info?.cash_on_delivery && { k: 'পেমেন্ট', v: 'পণ্য হাতে পেয়ে টাকা দিন (ক্যাশ অন ডেলিভারি)' },
    info?.check_before_pay && { k: 'চেক করে নিন', v: 'ডেলিভারির সময় পণ্য দেখে নিন' },
    info?.return_policy && { k: 'পণ্যে সমস্যা হলে', v: info.return_policy },
  ].filter(Boolean) as { k: string; v: string }[];

  const hasDetails = desc.kind !== 'empty' || benefits.length > 0 || specifications.length > 0;
  const faqJsonLd = questions.length ? JSON.stringify({
    '@context': 'https://schema.org', '@type': 'FAQPage',
    mainEntity: questions.map((f) => ({ '@type': 'Question', name: f.q, acceptedAnswer: { '@type': 'Answer', text: f.a } })),
  }).replace(/</g, '\\u003c') : null;

  const panels: { id: string; title: string; icon: ReactNode; body: ReactNode; keepMounted?: boolean }[] = [];
  if (hasDetails) panels.push({
    id: 'details', title: 'Product Details', icon: <Package className="h-5 w-5" />, keepMounted: true,
    body: (
      <div className="space-y-5">
        {benefits.length > 0 && (
          <ul className="space-y-2">
            {benefits.map((b) => (
              <li key={b} className="flex items-start gap-3 text-[15px] font-medium leading-snug text-foreground">
                <span className="mt-[0.55em] h-1.5 w-1.5 shrink-0 rounded-full bg-primary" aria-hidden />{b}
              </li>
            ))}
          </ul>
        )}
        {desc.kind === 'html' && <div className="rd-prose rich-description max-w-none" dangerouslySetInnerHTML={{ __html: desc.html }} />}
        {desc.kind === 'text' && <div className="rich-description whitespace-pre-line">{desc.text}</div>}
        {specifications.length > 0 && (
          <dl className="divide-y divide-border rounded-lg border border-border">
            {specifications.map((s, i) => (
              <div key={`${s.spec_key}-${i}`} className="flex items-baseline justify-between gap-4 px-3 py-2.5 text-[15px]">
                <dt className="text-muted-foreground">{s.spec_key}</dt>
                <dd className="text-right font-semibold text-foreground">{s.spec_value}</dd>
              </div>
            ))}
          </dl>
        )}
      </div>
    ),
  });
  if (delivery.length) panels.push({
    id: 'delivery', title: 'Delivery & Payment', icon: <Truck className="h-5 w-5" />,
    body: (
      <dl className="space-y-3">
        {delivery.map((d) => (
          <div key={d.k}>
            <dt className="text-[13px] font-semibold uppercase tracking-wide text-muted-foreground">{d.k}</dt>
            <dd className="mt-0.5 whitespace-pre-line text-[15px] text-foreground">{d.v}</dd>
          </div>
        ))}
      </dl>
    ),
  });
  if (questions.length) panels.push({
    id: 'faq', title: 'Questions & Answers', icon: <HelpCircle className="h-5 w-5" />, keepMounted: true,
    body: (
      <dl className="space-y-4">
        {questions.map((f, i) => (
          <div key={i}>
            <dt className="text-[15px] font-semibold text-foreground">{f.q}</dt>
            <dd className="mt-1 whitespace-pre-line text-[15px] font-medium leading-relaxed text-foreground">{f.a}</dd>
          </div>
        ))}
      </dl>
    ),
  });
  if (reviewCount > 0) panels.push({
    id: 'reviews', title: `Customer Reviews (${reviewCount})`, icon: <Star className="h-5 w-5" />,
    body: <Suspense fallback={null}><ProductReviews productId={productId} embedded /></Suspense>,
  });

  if (!panels.length) return null;
  return (
    <>
      <AccordionPrimitive.Root type="single" collapsible value={open} onValueChange={onOpenChange} id="product-info" data-product-info
        className="divide-y divide-border overflow-hidden rounded-xl border border-border bg-card font-bangla shadow-sm">
        {panels.map((p) => (
          <AccordionPrimitive.Item key={p.id} value={p.id} data-panel={p.id}>
            <AccordionPrimitive.Header>
              <AccordionPrimitive.Trigger className="group flex min-h-14 w-full items-center gap-3 px-4 py-3 text-left touch-manipulation md:px-6">
                <span className="text-primary" aria-hidden>{p.icon}</span>
                <span className="flex-1 font-sans text-[15px] font-semibold uppercase tracking-[0.08em] text-foreground">{p.title}</span>
                <ChevronDown className="h-5 w-5 shrink-0 text-muted-foreground transition-transform duration-200 group-data-[state=open]:rotate-180" aria-hidden />
              </AccordionPrimitive.Trigger>
            </AccordionPrimitive.Header>
            <AccordionPrimitive.Content forceMount={p.keepMounted ? true : undefined}
              className="px-4 pb-5 text-[15px] font-medium leading-relaxed text-foreground data-[state=closed]:hidden md:px-6">
              {p.body}
            </AccordionPrimitive.Content>
          </AccordionPrimitive.Item>
        ))}
      </AccordionPrimitive.Root>
      {faqJsonLd && <script type="application/ld+json" dangerouslySetInnerHTML={{ __html: faqJsonLd }} />}
    </>
  );
}
