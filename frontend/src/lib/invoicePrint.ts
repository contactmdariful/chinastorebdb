import { createElement } from 'react';
import { supabase } from '@/integrations/supabase/client';
import PrintableInvoice from '@/components/admin/PrintableInvoice';
import type { Order } from '@/types/database';
import { escapeHtml, writePrintWindow } from './printWindow';

/** Plain CSS for the printed invoice (the print window has no Tailwind). */
export const INVOICE_PRINT_CSS = `
                  * { margin: 0; padding: 0; box-sizing: border-box; }
                  body { font-family: system-ui, -apple-system, sans-serif; color: #1a1a1a; background: white; }
                  .print-invoice { padding: 2rem; max-width: 800px; margin: 0 auto; }
                  .flex { display: flex; }
                  .justify-between { justify-content: space-between; }
                  .justify-end { justify-content: flex-end; }
                  .items-start { align-items: flex-start; }
                  .text-right { text-align: right; }
                  .text-center { text-align: center; }
                  .text-left { text-align: left; }
                  .font-bold { font-weight: 700; }
                  .font-semibold { font-weight: 600; }
                  .font-medium { font-weight: 500; }
                  .text-2xl { font-size: 1.5rem; }
                  .text-xl { font-size: 1.25rem; }
                  .text-lg { font-size: 1.125rem; }
                  .text-sm { font-size: 0.875rem; }
                  .text-muted-foreground { color: #666; }
                  .uppercase { text-transform: uppercase; }
                  .capitalize { text-transform: capitalize; }
                  .border-b { border-bottom: 1px solid #e5e5e5; }
                  .border-b-2 { border-bottom: 2px solid #1a1a1a; }
                  .border-t { border-top: 1px solid #e5e5e5; }
                  .border-t-2 { border-top: 2px solid #1a1a1a; }
                  .border-foreground { border-color: #1a1a1a; }
                  .border-border { border-color: #e5e5e5; }
                  .pb-4 { padding-bottom: 1rem; }
                  .pt-4 { padding-top: 1rem; }
                  .py-2 { padding-top: 0.5rem; padding-bottom: 0.5rem; }
                  .py-3 { padding-top: 0.75rem; padding-bottom: 0.75rem; }
                  .mb-6 { margin-bottom: 1.5rem; }
                  .mt-1 { margin-top: 0.25rem; }
                  .mt-2 { margin-top: 0.5rem; }
                  .mt-4 { margin-top: 1rem; }
                  .mt-6 { margin-top: 1.5rem; }
                  .mt-8 { margin-top: 2rem; }
                  .mb-1 { margin-bottom: 0.25rem; }
                  .mb-2 { margin-bottom: 0.5rem; }
                  .p-3 { padding: 0.75rem; }
                  .gap-8 { gap: 2rem; }
                  .grid { display: grid; }
                  .grid-cols-2 { grid-template-columns: repeat(2, 1fr); }
                  .w-full { width: 100%; }
                  .w-64 { width: 16rem; }
                  .w-16 { width: 4rem; }
                  .w-12 { width: 3rem; }
                  .h-12 { height: 3rem; }
                  .whitespace-pre-wrap { white-space: pre-wrap; }
                  .bg-muted { background-color: #f5f5f5; }
                  .bg-gray-100 { background-color: #f3f4f6; }
                  .bg-gray-50 { background-color: #f9fafb; }
                  .bg-gray-900 { background-color: #111827; }
                  .text-white { color: #fff; }
                  .rounded { border-radius: 0.25rem; }
                  .object-cover { object-fit: cover; }
                  .flex-shrink-0 { flex-shrink: 0; }
                  .space-y-1 > * + * { margin-top: 0.25rem; }
                  .border { border: 1px solid #d1d5db; }
                  .border-gray-300 { border-color: #d1d5db; }
                  .border-gray-200 { border-color: #e5e7eb; }
                  .border-gray-900 { border-color: #111827; }
                  .border-l-4 { border-left: 4px solid; }
                  table { width: 100%; border-collapse: collapse; }
                  hr { border: none; border-top: 1px solid #d1d5db; }
                  svg { max-width: 160px; }
                  img { max-width: 100%; }
                  .invoice-logo { height: 56px; max-width: 180px; width: auto; object-fit: contain; display: block; }
                  .payment-badge { display: inline-block; margin-top: 6px; padding: 3px 12px; border-radius: 9999px; font-size: 11px; font-weight: 700; letter-spacing: 0.5px; }
                  .payment-badge-paid { background-color: #dcfce7; color: #166534; border: 1px solid #bbf7d0; }
                  .payment-badge-cod { background-color: #fef9c3; color: #854d0e; border: 1px solid #fde68a; }
                  .parcel-highlight { background-color: #111827 !important; color: #fff !important; padding: 1rem; border-radius: 0.25rem; border: 2px solid #111827; margin-top: 1rem; }
                  .parcel-highlight p { color: #fff !important; }
                  .parcel-highlight .text-gray-400 { color: #9ca3af !important; }
                  .text-xs { font-size: 0.75rem; } .text-gray-500 { color: #6b7280; } .text-gray-600 { color: #4b5563; } .text-gray-700 { color: #374151; } .text-gray-900 { color: #111827; }
                  .text-green-700 { color: #15803d; } .font-normal { font-weight: 400; } .mr-1 { margin-right: 0.25rem; } .ml-1 { margin-left: 0.25rem; }
                  .w-72 { width: 18rem; } .px-2 { padding-left: 0.5rem; padding-right: 0.5rem; } .py-1 { padding-top: 0.25rem; padding-bottom: 0.25rem; }
                  .py-1\\.5 { padding-top: 0.375rem; padding-bottom: 0.375rem; } .mb-4 { margin-bottom: 1rem; } .mb-5 { margin-bottom: 1.25rem; } .pl-3 { padding-left: 0.75rem; }
                  s { text-decoration: line-through; } td, th { vertical-align: middle; }
                  @media print {
                    body { print-color-adjust: exact; -webkit-print-color-adjust: exact; }
                  }
                `;

export function invoiceDocument(bodyHtml: string, title: string): string {
  return `<!DOCTYPE html><html><head><meta charset="utf-8"><title>${escapeHtml(title)}</title><style>${INVOICE_PRINT_CSS}</style></head><body>${bodyHtml}</body></html>`;
}

type SiteInfo = Parameters<typeof PrintableInvoice>[0]['siteInfo'];

/**
 * Invoice from the order list: loads the items and courier, renders the same invoice as the order page
 * and opens the browser print dialog — choose "Save as PDF" there to download it (Bangla text stays correct).
 */
export async function printOrderInvoice(w: Window, order: Order, siteInfo: SiteInfo) {
  const [{ data: items, error }, courier, ratesRow] = await Promise.all([
    supabase.from('order_items').select('*,products:product_id(product_images(image_url,sort_order))').eq('order_id', order.id),
    order.courier_id ? supabase.from('couriers').select('name').eq('id', order.courier_id).maybeSingle() : Promise.resolve({ data: null }),
    supabase.from('site_settings').select('value').eq('key', 'shipping_rates').maybeSingle(),
  ]);
  const rates = (ratesRow.data?.value ?? {}) as { inside_dhaka?: number; outside_dhaka?: number };
  const regularDelivery = Number((order.shipping_zone === 'outside_dhaka' ? rates.outside_dhaka : rates.inside_dhaka) || 0);
  if (error) throw error;
  const rows = ((items ?? []) as Record<string, unknown>[]).map((i) => {
    const imgs = ((i.products as { product_images?: { image_url: string; sort_order: number | null }[] } | null)?.product_images ?? [])
      .slice().sort((a, b) => (a.sort_order ?? 0) - (b.sort_order ?? 0));
    return { ...i, product_image: imgs[0]?.image_url ?? null };
  });
  const { renderToStaticMarkup } = await import('react-dom/server');
  const html = renderToStaticMarkup(createElement(PrintableInvoice, {
    order, orderItems: rows as never, siteInfo, courierName: (courier.data as { name?: string } | null)?.name, regularDelivery,
  }));
  writePrintWindow(w, invoiceDocument(html, `Invoice - ${order.order_number}`));
}
