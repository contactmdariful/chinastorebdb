import { createElement } from 'react';
import { supabase } from '@/integrations/supabase/client';
import { escapeHtml, writePrintWindow } from './printWindow';

/**
 * Parcel labels for thermal / sticker printers. One label per booked order (it needs the courier's
 * consignment ID): store, barcode + QR, consignment ID and courier, recipient, every item with its
 * quantity (so the packer knows what goes inside), money to collect and the order number.
 * Text shrinks automatically until the label fits its sticker.
 */
export interface LabelSize { key: string; label: string; w: number; h: number; unit: 'in' | 'mm' }

export const LABEL_SIZES: LabelSize[] = [
  { key: '2x2', label: '2 × 2 in (50 × 50 mm)', w: 2, h: 2, unit: 'in' },
  { key: '2x3', label: '2 × 3 in (50 × 75 mm)', w: 2, h: 3, unit: 'in' },
  { key: '60x70', label: '60 × 70 mm (2.4 × 2.75 in)', w: 60, h: 70, unit: 'mm' },
  { key: '2.5x3', label: '2.5 × 3 in (63 × 76 mm)', w: 2.5, h: 3, unit: 'in' },
  { key: '3x3', label: '3 × 3 in (75 × 75 mm)', w: 3, h: 3, unit: 'in' },
  { key: '3x4', label: '3 × 4 in (75 × 100 mm)', w: 3, h: 4, unit: 'in' },
  { key: '4x6', label: '4 × 6 in (100 × 150 mm)', w: 4, h: 6, unit: 'in' },
  { key: 'a4', label: 'A4 page (one label per page)', w: 210, h: 297, unit: 'mm' },
];
export const DEFAULT_LABEL_SIZE = '2x3';
const SIZE_KEY = 'zb_label_size';

export function savedLabelSize(): string {
  try {
    const v = localStorage.getItem(SIZE_KEY);
    return v && LABEL_SIZES.some((s) => s.key === v) ? v : DEFAULT_LABEL_SIZE;
  } catch {
    return DEFAULT_LABEL_SIZE;
  }
}
export function rememberLabelSize(key: string) {
  try { localStorage.setItem(SIZE_KEY, key); } catch { /* private mode */ }
}

export interface LabelOrder {
  id: string;
  order_number: string | number | null;
  customer_name: string;
  customer_phone: string;
  customer_address: string;
  shipping_zone?: string | null;
  subtotal: number | string | null;
  shipping_cost: number | string | null;
  discount_amount?: number | string | null;
  total: number | string | null;
  advance_payment_status?: string | null;
  advance_payment_amount?: number | string | null;
  consignment_id: string | null;
  tracking_code?: string | null;
  courier_id?: string | null;
}
export interface LabelStore { name: string; phone?: string }

const num = (v: unknown) => Number(v || 0);
const money = (v: number) => v.toLocaleString('en-US', { minimumFractionDigits: 2, maximumFractionDigits: 2 });

export function canPrintLabel(o: { consignment_id?: string | null; is_deleted?: boolean | null }) {
  return !!o.consignment_id && !o.is_deleted;
}

/** Money the rider collects: total minus an advance already paid. */
export function labelCod(o: LabelOrder): number {
  const adv = o.advance_payment_status === 'paid' ? num(o.advance_payment_amount) : 0;
  return Math.max(0, num(o.total) - adv);
}

export function trackingLink(courierCode: string | null | undefined, o: LabelOrder): string | null {
  const tc = o.tracking_code || '';
  switch (courierCode) {
    case 'steadfast': return tc ? `https://steadfast.com.bd/t/${tc}` : null;
    case 'pathao': return `https://merchant.pathao.com/tracking?consignment_id=${o.consignment_id}`;
    case 'redx': return tc ? `https://redx.com.bd/track-parcel/?trackingId=${tc}` : null;
    default: return null;
  }
}

async function barcodeSvg(value: string): Promise<string> {
  const JsBarcode = (await import('jsbarcode')).default;
  const svg = document.createElementNS('http://www.w3.org/2000/svg', 'svg');
  try {
    JsBarcode(svg, value, { format: 'CODE128', displayValue: false, margin: 0, height: 40, width: 2 });
  } catch {
    return '';
  }
  svg.setAttribute('preserveAspectRatio', 'none');
  svg.removeAttribute('width');
  svg.removeAttribute('height');
  return svg.outerHTML;
}

async function qrSvg(value: string): Promise<string> {
  const [{ QRCodeSVG }, { renderToStaticMarkup }] = await Promise.all([import('qrcode.react'), import('react-dom/server')]);
  return renderToStaticMarkup(createElement(QRCodeSVG, { value, size: 96, level: 'M', marginSize: 0 }));
}

interface LabelItem { order_id: string; product_name: string; quantity: number; size: string | null; color: string | null }

async function labelHtml(o: LabelOrder, items: LabelItem[], courier: { name: string; code: string } | undefined, store: LabelStore): Promise<string> {
  const cid = String(o.consignment_id);
  const link = trackingLink(courier?.code, o);
  const [bar, qr] = await Promise.all([barcodeSvg(cid), qrSvg(link || cid)]);
  const sub = num(o.subtotal), ship = num(o.shipping_cost), disc = num(o.discount_amount);
  const adv = o.advance_payment_status === 'paid' ? num(o.advance_payment_amount) : 0;
  const totalQty = items.reduce((t, i) => t + Number(i.quantity || 0), 0);
  const lines = items.map((i) => {
    const variant = [i.size, i.color].filter((x) => x && String(x).trim()).join(' · ');
    return `<div class="item"><span class="name">${escapeHtml(i.product_name)}${variant ? `<small> (${escapeHtml(variant)})</small>` : ''}</span><b class="qty">x${i.quantity}</b></div>`;
  }).join('');
  const sums = [
    `<div class="row"><span>Subtotal</span><span>${money(sub)}</span></div>`,
    `<div class="row"><span>Delivery</span><span>${ship ? money(ship) : 'Free'}</span></div>`,
    disc ? `<div class="row"><span>Discount</span><span>−${money(disc)}</span></div>` : '',
    adv ? `<div class="row"><span>Advance paid</span><span>−${money(adv)}</span></div>` : '',
  ].join('');
  return `<section class="label"><div class="fit">
    <header><div class="store">${escapeHtml(store.name)}</div>${store.phone ? `<div class="sphone">${escapeHtml(store.phone)}</div>` : ''}</header>
    ${bar ? `<div class="barcode">${bar}</div>` : ''}
    <div class="ids"><div class="qr">${qr}</div><div><div class="cid">${escapeHtml(cid)}</div>
      ${courier ? `<span class="courier">${escapeHtml(courier.name)}</span>` : ''}
      ${o.tracking_code && o.tracking_code !== cid ? `<div class="tc">${escapeHtml(o.tracking_code)}</div>` : ''}</div></div>
    <div class="cap">RECIPIENT</div>
    <div class="rname">${escapeHtml(o.customer_name)}</div>
    <div class="rphone">${escapeHtml(o.customer_phone)}</div>
    <div class="raddr">${escapeHtml(o.customer_address)}</div>
    <div class="items"><div class="cap">ITEMS · ${totalQty} pcs</div>${lines || '<div class="item">—</div>'}</div>
    <div class="sums">${sums}</div>
    <div class="cod"><span>COD</span><span>৳ ${money(labelCod(o))}</span></div>
    <footer><span>#${escapeHtml(o.order_number)}</span><span>${escapeHtml(store.name)}</span></footer>
  </div></section>`;
}

function labelCss(size: LabelSize): string {
  const w = `${size.w}${size.unit}`, h = `${size.h}${size.unit}`;
  const widthIn = size.unit === 'in' ? size.w : size.w / 25.4;
  const base = Math.min(16, Math.max(8, widthIn * 4.8)); // start large; FIT_SCRIPT shrinks to fit
  return `@page { size: ${w} ${h}; margin: 0; }
  * { box-sizing: border-box; margin: 0; padding: 0; }
  html, body { background: #fff; color: #000; font-family: "Noto Sans Bengali", "Hind Siliguri", system-ui, -apple-system, "Segoe UI", Arial, sans-serif; }
  .label { width: ${w}; height: ${h}; padding: 0.09in; overflow: hidden; page-break-after: always; break-after: page; }
  .label:last-child { page-break-after: auto; break-after: auto; }
  .fit { font-size: ${base}pt; line-height: 1.2; }
  header { text-align: center; }
  .store { font-weight: 800; font-size: 1.25em; }
  .sphone { font-size: 0.85em; }
  .barcode { margin: 0.35em 0; } .barcode svg { width: 100%; height: 3em; display: block; }
  .ids { display: flex; align-items: center; gap: 0.5em; }
  .qr svg { width: 3.4em; height: 3.4em; display: block; }
  .cid { font-weight: 800; font-size: 1.2em; letter-spacing: 0.02em; word-break: break-all; }
  .courier { display: inline-block; border: 1.5px solid #000; border-radius: 3px; padding: 0 0.35em; font-weight: 700; margin-top: 0.15em; }
  .tc { font-size: 0.8em; }
  .cap { font-size: 0.7em; font-weight: 700; letter-spacing: 0.05em; color: #333; margin-top: 0.4em; }
  .rname { font-weight: 800; font-size: 1.3em; }
  .rphone { font-weight: 700; font-size: 1.1em; }
  .raddr { font-size: 0.95em; }
  .items { border-top: 1px dashed #000; border-bottom: 1px dashed #000; margin-top: 0.35em; padding: 0.15em 0 0.25em; }
  .items .cap { margin-top: 0; }
  .item { display: flex; justify-content: space-between; gap: 0.5em; }
  .item .qty { white-space: nowrap; font-size: 1.15em; }
  .item small { font-size: 0.85em; }
  .sums { padding-top: 0.2em; font-size: 0.9em; }
  .row { display: flex; justify-content: space-between; }
  .cod { display: flex; justify-content: space-between; font-weight: 800; font-size: 1.45em; border-top: 1.5px solid #000; margin-top: 0.15em; padding-top: 0.1em; }
  footer { display: flex; justify-content: space-between; border-top: 1px dashed #000; margin-top: 0.25em; padding-top: 0.15em; font-size: 0.8em; font-weight: 600; }
  @media screen { body { background: #e5e7eb; padding: 12px; } .label { background: #fff; margin: 0 auto 12px; box-shadow: 0 1px 3px rgba(0,0,0,.25); } }`;
}

/** Shrinks each label's text until it fits inside the sticker's padding (long addresses, many items). */
const FIT_SCRIPT = `<script>(function(){document.querySelectorAll('.label').forEach(function(l){var f=l.querySelector('.fit');var cs=getComputedStyle(l);var room=l.clientHeight-parseFloat(cs.paddingTop)-parseFloat(cs.paddingBottom)-1;var s=parseFloat(getComputedStyle(f).fontSize);var n=0;while(f.scrollHeight>room&&s>4.5&&n<120){s-=0.25;f.style.fontSize=s+'px';n++;}l.dataset.fit=f.scrollHeight<=room?'1':'0';});})();</script>`;

/**
 * Builds and prints labels for the given booked orders (skips any without a consignment ID).
 * Returns how many labels were printed.
 */
export async function printShippingLabels(w: Window, orders: LabelOrder[], sizeKey: string, store: LabelStore): Promise<number> {
  const size = LABEL_SIZES.find((s) => s.key === sizeKey) ?? LABEL_SIZES.find((s) => s.key === DEFAULT_LABEL_SIZE)!;
  const booked = orders.filter((o) => o.consignment_id);
  if (!booked.length) return 0;
  const ids = booked.map((o) => o.id);
  const courierIds = [...new Set(booked.map((o) => o.courier_id).filter(Boolean))] as string[];
  const [itemsRes, couriersRes] = await Promise.all([
    supabase.from('order_items').select('order_id,product_name,quantity,size,color').in('order_id', ids),
    courierIds.length ? supabase.from('couriers').select('id,name,code').in('id', courierIds) : Promise.resolve({ data: [], error: null }),
  ]);
  if (itemsRes.error) throw itemsRes.error;
  const items = (itemsRes.data ?? []) as LabelItem[];
  const couriers = new Map(((couriersRes.data ?? []) as { id: string; name: string; code: string }[]).map((c) => [c.id, c]));
  const labels = await Promise.all(booked.map((o) => labelHtml(o, items.filter((i) => i.order_id === o.id), o.courier_id ? couriers.get(o.courier_id) : undefined, store)));
  const title = booked.length === 1 ? `Label #${booked[0].order_number}` : `${booked.length} labels`;
  writePrintWindow(w, `<!DOCTYPE html><html><head><meta charset="utf-8"><title>${escapeHtml(title)}</title><style>${labelCss(size)}</style></head><body>${labels.join('')}${FIT_SCRIPT}</body></html>`);
  return booked.length;
}
