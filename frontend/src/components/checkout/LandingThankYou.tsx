import { useEffect, useState, type ReactNode } from 'react';
import { Link } from 'react-router-dom';
import { Check, Copy, MapPin, Phone, Truck } from 'lucide-react';
import { getPublicOrigin } from '@/lib/utils';
import AfterOrderOffer, { type AddedToOrder } from './AfterOrderOffer';

interface Item { productId?: string; productName: string; size: string; quantity: number; price: number }

export interface LandingThankYouProps {
  orderNumber: string;
  orderId?: string;
  customerName?: string;
  customerPhone?: string;
  customerAddress?: string;
  items: Item[];
  shippingCost?: number;
  total: number;
  paid?: boolean;
  shippingZone?: 'inside_dhaka' | 'outside_dhaka';
}

const ACCENT = '#E84E1B';
const taka = (n: number) => `৳${Number(n || 0).toLocaleString('en-US')}`;

/** The page's own screen, in the landing page's colours and font: no shop header or footer. */
export const ThankYouShell = ({ children }: { children: ReactNode }) => {
  useEffect(() => {
    document.body.classList.add('lp-lalsalu');
    return () => document.body.classList.remove('lp-lalsalu');
  }, []);
  return (
    <main className="flex min-h-[100dvh] flex-col items-center justify-center bg-[#FFF9F5] px-4 py-4 text-[#1C120E]">
      <div className="w-full max-w-md">{children}</div>
    </main>
  );
};

/** Order confirmation for landing-page buyers: thanks and the order, on one phone screen. */
export default function LandingThankYou({ orderNumber, orderId, customerName, customerPhone, customerAddress, items: initial, shippingCost, total: initialTotal, paid, shippingZone }: LandingThankYouProps) {
  // Products added from the "same delivery" offer show up in the order above.
  const [extra, setExtra] = useState<{ items: Item[]; total: number } | null>(null);
  const [copied, setCopied] = useState(false);
  const items = extra ? [...initial, ...extra.items] : initial;
  const total = extra?.total ?? initialTotal;
  const onAdded = (r: AddedToOrder) => setExtra((x) => ({
    items: [...(x?.items || []), { productName: r.productName, size: '', quantity: 1, price: r.unitPrice }],
    total: r.total,
  }));
  const copy = () => { void navigator.clipboard?.writeText(orderNumber).then(() => { setCopied(true); setTimeout(() => setCopied(false), 2000); }).catch(() => {}); };
  const invoice = `${getPublicOrigin()}/invoice/${encodeURIComponent(orderNumber)}${orderId ? `?k=${encodeURIComponent(orderId)}` : ''}`;

  return (
    <ThankYouShell>
      <div className="text-center">
        <div className="mx-auto flex h-16 w-16 items-center justify-center rounded-full bg-green-600 shadow-[0_0_0_8px_rgba(22,163,74,.15)] animate-in zoom-in duration-500">
          <Check className="h-9 w-9 text-white" strokeWidth={3.5} aria-hidden="true" />
        </div>
        <h1 className="mt-4 text-3xl font-extrabold" style={{ color: ACCENT }}>ধন্যবাদ!</h1>
        <p className="mt-1 text-lg font-bold leading-snug">আপনার অর্ডারটি আমরা পেয়েছি</p>
        <p className="text-sm leading-snug text-[#4D3B33]">অর্ডার নিশ্চিত করতে আমরা শীঘ্রই আপনাকে কল করব।</p>
      </div>

      <section className="mt-4 overflow-hidden rounded-2xl border border-[#FFD3BE] bg-white shadow-[0_10px_30px_rgba(232,78,27,.10)]">
        <div className="flex items-center justify-between border-b border-dashed border-[#FFD3BE] bg-[#FFF1EA] px-4 py-2.5">
          <p className="text-sm">অর্ডার নম্বর <b className="ml-1 text-xl" style={{ color: ACCENT }} data-testid="order-number">{orderNumber}</b></p>
          <button type="button" onClick={copy} className="flex items-center gap-1 text-sm font-bold" style={{ color: ACCENT }}>
            {copied ? <Check className="h-4 w-4" /> : <Copy className="h-4 w-4" />}{copied ? 'কপি হয়েছে' : 'কপি'}
          </button>
        </div>

        <div className="space-y-2 px-4 py-3 text-sm">
          {items.map((item, i) => (
            <div key={i} className="flex items-start justify-between gap-3">
              <p className="min-w-0 leading-snug">{item.productName}{item.size ? ` (${item.size})` : ''} <span className="whitespace-nowrap text-[#4D3B33]">× {item.quantity}</span></p>
              <p className="shrink-0 font-bold">{taka(item.price * item.quantity)}</p>
            </div>
          ))}
          {shippingCost !== undefined && (
            <div className="flex justify-between">
              <span>ডেলিভারি চার্জ</span>
              <span className={shippingCost ? 'font-bold' : 'font-bold text-green-700'}>{shippingCost ? taka(shippingCost) : 'ফ্রি'}</span>
            </div>
          )}
          <div className="flex items-center justify-between border-t border-[#FFD3BE] pt-2">
            <span className="text-base font-bold">{paid ? 'মোট (পরিশোধিত)' : 'পণ্য হাতে পেয়ে দিবেন'}</span>
            <span className="text-2xl font-extrabold" style={{ color: ACCENT }}>{taka(total)}</span>
          </div>
        </div>

        <div className="space-y-1.5 border-t border-[#FFD3BE] px-4 py-3 text-sm leading-snug">
          <p className="flex items-center gap-2"><Truck className="h-4 w-4 shrink-0 text-green-700" aria-hidden="true" />
            <span>ডেলিভারি পাবেন: <b>{shippingZone === 'inside_dhaka' ? '১-২ দিনে' : shippingZone === 'outside_dhaka' ? '২-৪ দিনে' : '১-৪ দিনে'}</b></span></p>
          {(customerName || customerPhone) && (
            <p className="flex items-center gap-2"><Phone className="h-4 w-4 shrink-0" style={{ color: ACCENT }} aria-hidden="true" />
              <span className="min-w-0">{[customerName, customerPhone].filter(Boolean).join(' · ')}</span></p>
          )}
          {customerAddress && (
            <p className="flex items-start gap-2"><MapPin className="mt-0.5 h-4 w-4 shrink-0" style={{ color: ACCENT }} aria-hidden="true" />
              <span className="line-clamp-2 min-w-0">{customerAddress}</span></p>
          )}
        </div>
      </section>

      {orderId && <div className="mt-3"><AfterOrderOffer orderId={orderId} onAdded={onAdded} productIds={initial.map((i) => i.productId).filter((id): id is string => !!id)} /></div>}

      <Link to="/" className="mt-4 flex h-12 items-center justify-center rounded-full text-lg font-extrabold text-white" style={{ background: ACCENT }}>ঠিক আছে</Link>
      <p className="mt-3 flex justify-center gap-6 text-sm font-bold text-[#4D3B33]">
        <Link to={`/track-order?order=${encodeURIComponent(orderNumber)}`} className="underline underline-offset-4">অর্ডার ট্র্যাক করুন</Link>
        <a href={invoice} className="underline underline-offset-4">ইনভয়েস</a>
      </p>
    </ThankYouShell>
  );
}
