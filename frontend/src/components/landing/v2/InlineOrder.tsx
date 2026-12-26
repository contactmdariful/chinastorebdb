import { useEffect, useMemo, useRef, useState } from 'react';
import { Minus, Plus } from 'lucide-react';
import { useCart } from '@/contexts/CartContext';
import { useActiveColors } from '@/hooks/useColors';
import { useFreeDelivery } from '@/hooks/useSettings';
import { bnTaka } from '@/lib/bnNumber';
import { unitPrice } from '@/lib/quantityTiers';
import { trackMetaEvent } from '@/lib/metaPixel';
import { trackAd } from '@/lib/trackingHub';
import { claimCheckoutEvent, checkoutSignature, endCheckoutSession } from '@/lib/metaCheckoutSession';
import type { LandingTheme } from '@/lib/lp/model';
import { lazyWithRetry } from '@/lib/lazyWithRetry';
import { Suspense } from 'react';

const CheckoutModal = lazyWithRetry(() => import('@/components/checkout/CheckoutModal'));
const MAX_QTY = 10;

/**
 * The order block that sits inside the landing page. The visitor picks colour and quantity, then fills the shop's own
 * order form right here (same form, delivery rules, coupons, fraud checks and order saving as the pop-up checkout).
 * AddToCart and InitiateCheckout are sent once per visit: right after the page's other events when the page opens
 * (LandingPage fires `zb:lp-order`, unless switched off in Landing settings), or when the visitor first touches the block.
 */
const VAR_THEME = { surface: 'var(--lp-surface)', text: 'var(--lp-text)', muted: 'var(--lp-muted)', accent: 'var(--lp-accent)', accentText: 'var(--lp-accentText)', radius: 14 };
const MUTED = (pct: number) => `color-mix(in srgb, var(--lp-muted) ${pct}%, transparent)`;
const FORM_CSS = `[data-inline-checkout] label,[data-inline-checkout] h3{color:var(--lp-text)!important}
[data-inline-checkout] .text-destructive{color:color-mix(in srgb,#ef4444 65%,var(--lp-text))!important}
[data-inline-checkout] [role=alert],[data-inline-checkout] [role=alert] *{background-color:#fff1f1!important;color:#9b111e!important}
[data-inline-checkout] input,[data-inline-checkout] textarea{border-color:color-mix(in srgb,var(--lp-accent) 45%,#d1d5db)!important}
[data-inline-checkout] button[type=submit]{background:var(--lp-accent)!important;color:var(--lp-accentText)!important}
[data-inline-checkout] .text-primary{color:var(--lp-accent)!important}
[data-inline-checkout] .border-primary{border-color:var(--lp-accent)!important}
[data-inline-checkout] .bg-primary\\/10{background:color-mix(in srgb,var(--lp-accent) 12%,transparent)!important}
[data-inline-checkout] .bg-primary:not(button){background:var(--lp-accent)!important}
[data-inline-checkout] .text-primary-foreground{color:var(--lp-accentText)!important}
[data-inline-checkout] input:focus-visible,[data-inline-checkout] button:focus-visible{outline-color:var(--lp-accent)!important}`;

export interface OrderOpts { submitLabel?: string; showProduct?: boolean; showColors?: boolean; showQty?: boolean; fieldBg?: string; fieldBorder?: string; fieldRadius?: number; title?: string; packagesTitle?: string }

/** One choice in the package list. */
export interface PackageOption { id: string; name_en: string; price: number; compare_price: number | null; image?: string }

export default function InlineOrder({ product, theme: realTheme, opts = {}, packages = [], onPick }: { product: any; theme?: LandingTheme; opts?: OrderOpts; packages?: PackageOption[]; onPick?: (id: string) => void }) {
  const theme = { ...VAR_THEME, radius: realTheme?.radius ?? 14 };
  const { setItem, singleQuantityMode } = useCart();
  const { data: globalColors = [] } = useActiveColors();
  const freeDelivery = useFreeDelivery(product?.free_shipping);
  const [qty, setQty] = useState(1);
  const [color, setColor] = useState<string | null>(null);
  const [active, setActive] = useState(false);

  const variants: any[] = product?.variants ?? [];
  const colors = useMemo(() => {
    const names = [...new Set(variants.flatMap((v) => (v.color ? [v.color.name] : [])))];
    return globalColors.filter((c: any) => names.includes(c.name));
  }, [variants, globalColors]);
  const stockOf = (name: string) => variants.filter((v) => v.color?.name === name).reduce((s, v) => s + v.stock, 0);

  // Pre-select the first colour that is in stock, so the form is never blocked on a choice.
  useEffect(() => {
    if (!colors.length) { if (color) setColor(null); return; }
    // Also after switching to a package that has other colours.
    if (!colors.some((c: any) => c.name === color)) { const first = colors.find((c: any) => stockOf(c.name) > 0) || colors[0]; setColor(first.name); }
  }, [colors]); // eslint-disable-line react-hooks/exhaustive-deps

  const tiers = product?.quantity_tiers || [];
  useEffect(() => {
    if (!product) return;
    if (colors.length && !color) return;
    setItem({
      productId: product.id, productName: product.name_en, price: product.price, comparePrice: product.compare_price,
      color: color || undefined, colorHex: colors.find((c: any) => c.name === color)?.hex_code,
      quantity: singleQuantityMode ? 1 : qty, imageUrl: product.images?.[0]?.image_url, tiers,
    });
  }, [product?.id, product?.price, color, qty, singleQuantityMode, colors.length]); // eslint-disable-line react-hooks/exhaustive-deps

  // AddToCart, then InitiateCheckout: once each, when an order button is pressed or the form is first touched.
  const started = useRef<string>('');
  const startCheckout: { (): void; ready: () => boolean } = Object.assign(() => {
    if (!product || started.current === product.id) return;
    started.current = product.id;
    const value = unitPrice(product.price, tiers, qty) * qty;
    void trackMetaEvent('AddToCart', { content_ids: [product.id], value, currency: 'BDT', num_items: qty });
    trackAd('add_to_cart', { value, items: [{ id: product.id, name: product.name_en, price: unitPrice(product.price, tiers, qty), quantity: qty }] });
    const ic = claimCheckoutEvent(checkoutSignature([{ productId: product.id }]), 'ic');
    if (ic) void trackMetaEvent('InitiateCheckout', { content_ids: [product.id], content_type: 'product', value, currency: 'BDT', num_items: qty }, { eventId: ic });
    if (ic) trackAd('begin_checkout', { value, items: [{ id: product.id, name: product.name_en, price: unitPrice(product.price, tiers, qty), quantity: qty }] });
  }, { ready: () => !!product });
  startCheckout.ready = () => !!product;
  const startRef = useRef(startCheckout);
  startRef.current = startCheckout;
  // The page asks for the events with `zb:lp-order` and a pending flag. If this block is not ready yet (no product, not
  // mounted), the flag stays set and the events go out the moment it is — they are never lost to timing.
  const pending = () => (window as any).__zbLpPending === true;
  const run = () => {
    if (!startRef.current.ready()) return;
    (window as any).__zbLpPending = false;
    endCheckoutSession();
    startRef.current();
  };
  useEffect(() => {
    const on = () => run();
    window.addEventListener('zb:lp-order', on);
    if (pending()) run();
    return () => window.removeEventListener('zb:lp-order', on);
  }, [product?.id]); // eslint-disable-line react-hooks/exhaustive-deps
  const touch = () => {
    setActive(true);
    startCheckout();
  };

  if (!product) return <p style={{ textAlign: 'center', opacity: .7 }}>Attach a product to this page to show the order form.</p>;
  const each = unitPrice(product.price, tiers, qty);
  const soldOut = variants.length > 0 && variants.reduce((s, v) => s + v.stock, 0) <= 0;
  const line = { border: `1px solid ${MUTED(27)}` };

  return (
    <div id="order" onFocusCapture={touch} onPointerDownCapture={touch}
      style={{ background: theme.surface, color: theme.text, borderRadius: Math.min(theme.radius + 4, 26), padding: 'clamp(16px,4cqw,28px)', boxShadow: '0 12px 40px rgba(0,0,0,.14)', scrollMarginTop: 16, ...line }}>
      {opts.title && <div style={{ fontWeight: 800, fontSize: 20, marginBottom: 12 }}>{opts.title}</div>}
      {packages.length > 1 && (
        <div role="radiogroup" aria-label="প্রোডাক্ট নির্বাচন" style={{ marginBottom: 14 }}>
          <div style={{ fontWeight: 800, fontSize: 18, marginBottom: 10 }}>{opts.packagesTitle || 'আপনার প্রোডাক্ট নির্বাচন করুন'}</div>
          <div style={{ display: 'grid', gap: 10 }}>
            {packages.map((o) => {
              const on = o.id === product.id;
              return (
                <button key={o.id} type="button" role="radio" aria-checked={on} onClick={() => { touch(); onPick?.(o.id); }}
                  style={{ display: 'flex', alignItems: 'center', gap: 12, textAlign: 'left', width: '100%', padding: 12, borderRadius: 14, cursor: 'pointer', color: theme.text,
                    border: `2px solid ${on ? theme.accent : MUTED(27)}`, background: on ? `color-mix(in srgb,${theme.accent} 8%,transparent)` : 'transparent' }}>
                  {o.image && <img src={o.image} alt="" width={64} height={64} style={{ width: 64, height: 64, borderRadius: 10, objectFit: 'cover', flex: 'none' }} />}
                  <span style={{ flex: 1, minWidth: 0 }}>
                    <span style={{ display: 'block', fontWeight: 700, lineHeight: 1.35 }}>{o.name_en}</span>
                    <span style={{ display: 'block', marginTop: 2 }}>
                      {o.compare_price != null && o.compare_price > o.price && <s style={{ fontSize: 14, opacity: .55, marginRight: 8 }}>{bnTaka(o.compare_price)}</s>}
                      <b style={{ color: theme.accent, fontSize: 19 }}>{bnTaka(o.price)}</b>
                    </span>
                  </span>
                  <span aria-hidden style={{ width: 24, height: 24, borderRadius: 99, flex: 'none', display: 'flex', alignItems: 'center', justifyContent: 'center', fontSize: 15, fontWeight: 800,
                    border: `2px solid ${on ? theme.accent : MUTED(45)}`, background: on ? theme.accent : 'transparent', color: theme.accentText }}>{on ? '✓' : ''}</span>
                </button>
              );
            })}
          </div>
        </div>
      )}
      {packages.length < 2 && opts.showProduct !== false && <div style={{ display: 'flex', gap: 14, alignItems: 'center', marginBottom: 14 }}>
        {product.images?.[0]?.image_url && <img src={product.images[0].image_url} alt="" width={72} height={72} style={{ width: 72, height: 72, borderRadius: 12, objectFit: 'cover', flex: 'none' }} />}
        <div style={{ minWidth: 0 }}>
          <div style={{ fontWeight: 800, lineHeight: 1.3 }}>{product.name_en}</div>
          <div style={{ fontWeight: 800, color: theme.accent, fontSize: 20 }}>{bnTaka(each)}{product.compare_price > product.price && <s style={{ fontSize: 14, marginLeft: 8, opacity: .55, color: theme.text }}>{bnTaka(product.compare_price)}</s>}</div>
          {(freeDelivery || product.free_shipping) && <div style={{ fontSize: 13, color: theme.accent, fontWeight: 600 }}>ফ্রি ডেলিভারি</div>}
        </div>
      </div>}

      {tiers.length > 0 && (
        <div style={{ display: 'flex', flexWrap: 'wrap', gap: 8, marginBottom: 12 }}>
          {tiers.map((tr: any) => (
            <button key={tr.qty} type="button" onClick={() => { touch(); setQty(Math.min(MAX_QTY, tr.qty)); }}
              style={{ border: `1.5px solid ${theme.accent}`, color: qty === tr.qty ? theme.accentText : theme.accent, background: qty === tr.qty ? theme.accent : 'transparent', borderRadius: 99, padding: '5px 12px', fontSize: 14, fontWeight: 600 }}>
              {tr.qty}টি নিলে প্রতিটি {bnTaka(tr.price)}
            </button>
          ))}
        </div>
      )}

      {colors.length > 0 && opts.showColors !== false && (
        <div style={{ marginBottom: 12 }}>
          <div style={{ fontSize: 14, fontWeight: 600, marginBottom: 6 }}>রঙ</div>
          <div style={{ display: 'flex', flexWrap: 'wrap', gap: 8 }}>
            {colors.map((c: any) => {
              const out = stockOf(c.name) <= 0, on = color === c.name;
              return (
                <button key={c.id} type="button" disabled={out} onClick={() => { touch(); setColor(c.name); }} aria-pressed={on}
                  style={{ display: 'flex', alignItems: 'center', gap: 8, borderRadius: 99, padding: '6px 12px', fontSize: 14, border: `2px solid ${on ? theme.accent : MUTED(33)}`, background: 'transparent', color: theme.text, opacity: out ? .4 : 1 }}>
                  <span style={{ width: 16, height: 16, borderRadius: 99, background: c.hex_code, border: '1px solid #0003' }} />{c.name}{out && ' (শেষ)'}
                </button>
              );
            })}
          </div>
        </div>
      )}

      {!singleQuantityMode && opts.showQty !== false && (
        <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', marginBottom: 14 }}>
          <span style={{ fontSize: 14, fontWeight: 600 }}>পরিমাণ</span>
          <span style={{ display: 'flex', alignItems: 'center', gap: 12 }}>
            <button type="button" aria-label="কমান" onClick={() => { touch(); setQty((q) => Math.max(1, q - 1)); }} style={{ width: 40, height: 40, borderRadius: 99, display: 'flex', alignItems: 'center', justifyContent: 'center', ...line, background: 'transparent', color: theme.text }}><Minus width={16} height={16} /></button>
            <b style={{ width: 24, textAlign: 'center', fontSize: 18 }}>{qty}</b>
            <button type="button" aria-label="বাড়ান" onClick={() => { touch(); setQty((q) => Math.min(MAX_QTY, q + 1)); }} style={{ width: 40, height: 40, borderRadius: 99, display: 'flex', alignItems: 'center', justifyContent: 'center', ...line, background: 'transparent', color: theme.text }}><Plus width={16} height={16} /></button>
          </span>
        </div>
      )}

      <style>{FORM_CSS}{[
        opts.fieldBg && `[data-inline-checkout] input,[data-inline-checkout] textarea,[data-inline-checkout] select,[data-inline-checkout] [role=combobox]{background:${opts.fieldBg}!important}`,
        opts.fieldBorder && `[data-inline-checkout] input,[data-inline-checkout] textarea,[data-inline-checkout] select,[data-inline-checkout] [role=combobox]{border-color:${opts.fieldBorder}!important}`,
        opts.fieldRadius !== undefined && `[data-inline-checkout] input,[data-inline-checkout] textarea,[data-inline-checkout] select,[data-inline-checkout] [role=combobox],[data-inline-checkout] button[type=submit]{border-radius:${opts.fieldRadius}px!important}`,
      ].filter(Boolean).join('\n')}</style>
      {soldOut ? <p style={{ textAlign: 'center', fontWeight: 700, padding: 16 }}>স্টক শেষ</p> : (
        <Suspense fallback={<div style={{ height: 280 }} />}><CheckoutModal inline inlineActive={active} submitLabel={opts.submitLabel} /></Suspense>
      )}
    </div>
  );
}
