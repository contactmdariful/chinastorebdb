import { useEffect, useState } from 'react';
import { Clock, Truck } from 'lucide-react';
import { Accordion, AccordionContent, AccordionItem, AccordionTrigger } from '@/components/ui/accordion';
import { useShippingRates } from '@/hooks/useSettings';
import { usePurchaseInfo, type PurchaseInfo } from '@/lib/storeSettings';
import { isOfferLive } from '@/lib/productOffers';
import { bnTaka, bnNumber } from '@/lib/bnNumber';
import { trackOrderButton } from '@/lib/clarityEvents';
import { cn } from '@/lib/utils';

/** "বাংলা নাম | English name" → main + small subtitle (one name, no repetition). */
export function splitProductName(name: string): { main: string; sub: string | null } {
  const parts = name.split(/\s+\|\s+/).map((p) => p.trim()).filter(Boolean);
  if (parts.length < 2) return { main: name, sub: null };
  return { main: parts[0], sub: parts.slice(1).join(' · ') };
}

function useCountdown(endsAt: string | null | undefined) {
  const [now, setNow] = useState(() => Date.now());
  const live = isOfferLive(endsAt, now);
  useEffect(() => {
    if (!live) return;
    const t = window.setInterval(() => setNow(Date.now()), 30_000);
    return () => window.clearInterval(t);
  }, [live]);
  if (!live || !endsAt) return null;
  const ms = Date.parse(endsAt) - now;
  const d = Math.floor(ms / 86400_000);
  const h = Math.floor((ms % 86400_000) / 3600_000);
  const m = Math.floor((ms % 3600_000) / 60_000);
  return d > 0 ? `${bnNumber(d)} দিন ${bnNumber(h)} ঘণ্টা` : h > 0 ? `${bnNumber(h)} ঘণ্টা ${bnNumber(m)} মিনিট` : `${bnNumber(Math.max(1, m))} মিনিট`;
}

interface OfferBlockProps {
  price: number;
  comparePrice?: number | null;
  discountPercent: number;
  savings: number;
  offerEndsAt?: string | null;
  /** Free delivery is on for this product (and switched on in Settings): say it right under the price. */
  freeShipping?: boolean;
  /** Tapping the price orders (customers tap it expecting to buy). */
  onOrder?: () => void;
}

/**
 * Price row, one line: ৳2,999 (big), the old price struck out, then a green "Save ৳1,501" pill.
 * Every number comes from the product's price and regular (compare) price. The whole row is a button.
 */
export function OfferBlock({ price, comparePrice, savings, offerEndsAt, freeShipping, onOrder }: OfferBlockProps) {
  const left = useCountdown(offerEndsAt);
  const discounted = !!comparePrice && comparePrice > price;
  const body = (
    <span className="flex flex-wrap items-center gap-x-2.5 gap-y-1.5">
      <span className="text-[38px] font-extrabold leading-none tracking-tight text-primary sm:text-5xl">{bnTaka(price)}</span>
      {discounted && <span className="text-xl font-semibold text-muted-foreground line-through decoration-2 sm:text-2xl">{bnTaka(comparePrice!)}</span>}
      {discounted && savings > 0 && (
        <span className="rounded-md bg-emerald-600 px-3 py-1.5 text-base font-bold leading-none text-white sm:text-lg">Save {bnTaka(savings)}</span>
      )}
      {/* Desktop: next to "Save". Phones and tablets show the same badge in the always-visible order bar instead. */}
      {freeShipping && (
        <span className="hidden items-center gap-1.5 rounded-md bg-sky-600 px-3 py-1.5 text-base font-bold leading-none text-white shadow-sm lg:inline-flex lg:text-lg" data-testid="free-delivery-note">
          <Truck className="h-5 w-5 shrink-0" aria-hidden="true" />ফ্রি ডেলিভারি
        </span>
      )}
    </span>
  );
  return (
    <div className="font-bangla">
      {onOrder ? (
        <button type="button" data-order-source="price_box" aria-label={`${bnTaka(price)} দামে অর্ডার করুন`}
          onClick={() => { trackOrderButton('price_box'); onOrder(); }}
          className="block w-full min-h-11 text-left touch-manipulation">
          {body}
        </button>
      ) : <div>{body}</div>}
      {left && (
        <p className="mt-2 inline-flex items-center gap-1.5 rounded-md bg-amber-100 px-2 py-1 text-sm font-medium text-amber-900 dark:bg-amber-950/50 dark:text-amber-200">
          <Clock className="h-4 w-4" />অফার শেষ হবে {left} পর
        </p>
      )}
    </div>
  );
}

/** Short description: three lines, muted, with "আরও পড়ুন" when it is longer. */
export function ShortDescription({ text }: { text: string }) {
  const [open, setOpen] = useState(false);
  const [long, setLong] = useState(false);
  const ref = (el: HTMLParagraphElement | null) => {
    if (el && !open) setLong(el.scrollHeight > el.clientHeight + 2);
  };
  return (
    <div className="font-bangla">
      <p ref={ref} className={cn('whitespace-pre-line text-[15px] font-medium leading-relaxed text-foreground md:text-base', !open && 'line-clamp-3')}>
        {text}
      </p>
      {(long || open) && (
        <button type="button" onClick={() => setOpen((v) => !v)} className="mt-1 min-h-9 text-sm font-semibold text-primary touch-manipulation">
          {open ? 'কম দেখুন' : 'আরও পড়ুন'}
        </button>
      )}
    </div>
  );
}

/** Delivery charge sentence from Settings: free, or the two zone rates. */
export function deliveryChargeText(freeShipping: boolean, rates?: { inside_dhaka: number; outside_dhaka: number }) {
  if (freeShipping) return 'সারা বাংলাদেশে ফ্রি ডেলিভারি';
  if (!rates) return null;
  return `ঢাকার ভিতরে ${bnTaka(rates.inside_dhaka)}, ঢাকার বাইরে ${bnTaka(rates.outside_dhaka)}`;
}

function deliveryTime(info?: PurchaseInfo) {
  if (!info) return null;
  const parts = [info.delivery_days_dhaka && `ঢাকায় ${info.delivery_days_dhaka}`, info.delivery_days_outside && `বাইরে ${info.delivery_days_outside}`].filter(Boolean);
  return parts.length ? parts.join(', ') : null;
}

/** Three short promises in one row under the price (texts from Settings → Delivery & Guarantee). */
export function TrustRow() {
  const { data: info } = usePurchaseInfo();
  const time = deliveryTime(info);
  const items = [
    info?.cash_on_delivery && 'পণ্য হাতে পেয়ে টাকা দিন',
    info?.check_before_pay && 'ডেলিভারির সময় পণ্য দেখে নিন',
    time && `ডেলিভারি: ${time}`,
  ].filter(Boolean) as string[];
  if (!items.length) return null;
  return (
    <ul className="grid divide-x divide-border rounded-lg border border-border font-bangla"
      style={{ gridTemplateColumns: `repeat(${items.length}, minmax(0, 1fr))` }} aria-label="অর্ডারের নিশ্চয়তা">
      {items.map((text) => (
        <li key={text} className="flex items-center justify-center px-1.5 py-2.5 text-center text-[13px] font-semibold leading-snug text-foreground">
          {text}
        </li>
      ))}
    </ul>
  );
}

/** Key benefits, one line each (Admin → Products → Key benefits). Hidden when empty. */
export function HighlightsSection({ highlights }: { highlights?: string[] | null }) {
  const rows = (highlights || []).map((h) => h.trim()).filter(Boolean);
  if (!rows.length) return null;
  return (
    <section className="font-bangla" aria-labelledby="product-highlights-title">
      <h2 id="product-highlights-title" className="mb-2.5 text-lg font-bold md:text-2xl">মূল সুবিধা</h2>
      <ul className="space-y-2.5">
        {rows.map((h) => (
          <li key={h} className="flex items-start gap-3 text-[15px] font-medium leading-snug text-foreground md:text-base">
            <span className="mt-[0.55em] h-1.5 w-1.5 shrink-0 rounded-full bg-primary" aria-hidden />
            <span>{h}</span>
          </li>
        ))}
      </ul>
    </section>
  );
}

/** Size and other specifications (Admin → Products → Specifications). Hidden when empty. */
export function SpecsSection({ specifications }: { specifications: Array<{ spec_key: string; spec_value: string }> }) {
  if (!specifications.length) return null;
  return (
    <section className="font-bangla" aria-labelledby="product-specs-title">
      <h2 id="product-specs-title" className="mb-2.5 text-lg font-bold md:text-2xl">মাপ ও বিবরণ</h2>
      <dl className="divide-y divide-border rounded-lg border border-border">
        {specifications.map((s, i) => (
          <div key={`${s.spec_key}-${i}`} className="flex items-baseline justify-between gap-4 px-3 py-2.5 text-[15px]">
            <dt className="text-muted-foreground">{s.spec_key}</dt>
            <dd className="text-right font-semibold text-foreground">{s.spec_value}</dd>
          </div>
        ))}
      </dl>
    </section>
  );
}

interface FaqProps {
  freeShipping: boolean;
  faqs?: { q: string; a: string }[] | null;
}

/** Questions: the product's own first, then delivery/payment answers built from Settings. Closed at first. */
export function FaqSection({ freeShipping, faqs }: FaqProps) {
  const { data: info } = usePurchaseInfo();
  const { data: rates } = useShippingRates();
  const charge = deliveryChargeText(freeShipping, rates);
  const time = deliveryTime(info);

  const general = [
    time && { q: 'অর্ডার করলে কতদিনে পাবো?', a: `সাধারণত ${time}।` },
    charge && { q: 'ডেলিভারি চার্জ কত?', a: freeShipping ? 'কোনো চার্জ নেই, সারা বাংলাদেশে ডেলিভারি ফ্রি।' : `${charge}।` },
    info?.cash_on_delivery && { q: 'আগে টাকা দিতে হবে?', a: `না। পণ্য হাতে পেয়ে টাকা দেবেন${info.check_before_pay ? ', ডেলিভারির সময় দেখে নিয়ে তারপর' : ''}।` },
    info?.return_policy && { q: 'পণ্য ভাঙা বা ত্রুটিপূর্ণ হলে কী হবে?', a: info.return_policy },
  ].filter(Boolean) as { q: string; a: string }[];
  const own = (faqs || []).filter((f) => f.q?.trim() && f.a?.trim());
  const ownQs = new Set(own.map((f) => f.q.trim()));
  const all = [...own, ...general.filter((g) => !ownQs.has(g.q))];
  if (!all.length) return null;

  const jsonLd = JSON.stringify({
    '@context': 'https://schema.org', '@type': 'FAQPage',
    mainEntity: all.map((f) => ({ '@type': 'Question', name: f.q, acceptedAnswer: { '@type': 'Answer', text: f.a } })),
  }).replace(/</g, '\\u003c');

  return (
    <section className="font-bangla" aria-labelledby="product-faq-title">
      <h2 id="product-faq-title" className="mb-2 text-lg font-bold md:text-2xl">সাধারণ প্রশ্ন</h2>
      <Accordion type="multiple" className="rounded-xl border px-4">
        {all.map((f, i) => (
          <AccordionItem key={i} value={`q${i}`} className={cn(i === all.length - 1 && 'border-b-0')}>
            <AccordionTrigger className="text-left text-[15px] font-semibold">{f.q}</AccordionTrigger>
            <AccordionContent className="whitespace-pre-line text-[15px] leading-relaxed text-muted-foreground">{f.a}</AccordionContent>
          </AccordionItem>
        ))}
      </Accordion>
      <script type="application/ld+json" dangerouslySetInnerHTML={{ __html: jsonLd }} />
    </section>
  );
}

interface QuantityOfferProps {
  price: number;
  tiers: { qty: number; price: number }[];
  quantity: number;
  maxQuantity: number;
  onChange: (qty: number) => void;
}

/** "বেশি নিলে বেশি সাশ্রয়": one row per option (1 item, then each offer). Hidden without an offer. */
export function QuantityOffer({ price, tiers, quantity, maxQuantity, onChange }: QuantityOfferProps) {
  const options = [{ qty: 1, price }, ...tiers.filter((t) => t.price < price && t.qty <= maxQuantity)];
  if (options.length < 2) return null;
  const active = [...options].reverse().find((o) => quantity >= o.qty)?.qty ?? 1;
  return (
    <fieldset className="font-bangla">
      <legend className="mb-2 text-[15px] font-bold text-foreground">বেশি নিলে বেশি সাশ্রয়</legend>
      <div className="divide-y divide-border overflow-hidden rounded-lg border border-border">
        {options.map((o) => {
          const selected = active === o.qty;
          const saving = (price - o.price) * o.qty;
          return (
            <button key={o.qty} type="button" role="radio" aria-checked={selected} data-quantity-offer={o.qty}
              onClick={() => onChange(o.qty)}
              className={cn('flex w-full items-center justify-between gap-3 px-3 py-3 text-left touch-manipulation',
                selected ? 'bg-primary/5' : 'bg-background')}>
              <span className="flex items-center gap-2.5">
                <span className={cn('flex h-4 w-4 shrink-0 items-center justify-center rounded-full border-2', selected ? 'border-primary' : 'border-muted-foreground/40')}>
                  {selected && <span className="h-2 w-2 rounded-full bg-primary" />}
                </span>
                <span className="text-[15px] font-semibold text-foreground">
                  {o.qty} pcs{o.qty > 1 && <span className="font-normal text-muted-foreground"> · {bnTaka(o.price)} each</span>}
                </span>
              </span>
              <span className="text-right">
                <span className="block text-[15px] font-bold text-foreground">{bnTaka(o.price * o.qty)}</span>
                {saving > 0 && <span className="block text-xs font-semibold text-emerald-700 dark:text-emerald-400">Save {bnTaka(saving)}</span>}
              </span>
            </button>
          );
        })}
      </div>
    </fieldset>
  );
}
