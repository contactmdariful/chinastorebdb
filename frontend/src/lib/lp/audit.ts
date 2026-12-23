import type { PageContent, Widget } from './model';

export interface AuditItem { level: 'error' | 'warn'; text: string }
export interface AuditMeta { product_id?: string | null; seo_title?: string | null; seo_description?: string | null; mode?: 'builder' | 'html' }

export const allWidgets = (c: PageContent): Widget[] => c.sections.flatMap((s) => s.columns.flatMap((col) => col.widgets));

/** Checks to run before publishing. Errors mean orders cannot come in; warnings are things that cost clicks or search traffic. */
export function auditPage(c: PageContent, meta: AuditMeta): AuditItem[] {
  const out: AuditItem[] = [];
  const ws = allWidgets(c);
  const hasForm = ws.some((w) => w.type === 'checkout');
  if (!meta.product_id) out.push({ level: 'error', text: 'No product is chosen, so the order form and price cannot work.' });
  if (meta.mode !== 'html') {
    if (c.sections.length === 0) out.push({ level: 'error', text: 'The page is empty.' });
    if (!hasForm) out.push({ level: 'error', text: 'There is no order form on the page. Add the “Order form” widget.' });
    if (!ws.some((w) => w.type === 'button')) out.push({ level: 'warn', text: 'There is no order button. Visitors need something to tap that scrolls to the form.' });
    if (!ws.some((w) => w.type === 'heading' && w.props.tag === 'h1')) out.push({ level: 'warn', text: 'There is no main (H1) heading. Set one heading to H1 for search and clarity.' });
    const noAlt = ws.filter((w) => w.type === 'image' && !String(w.props.alt || '').trim()).length;
    if (noAlt) out.push({ level: 'warn', text: `${noAlt} image${noAlt > 1 ? 's have' : ' has'} no description (alt text).` });
    const empty = ws.filter((w) => (w.type === 'heading' || w.type === 'text' || w.type === 'button') && !String(w.props.text || '').trim()).length;
    if (empty) out.push({ level: 'warn', text: `${empty} text, heading or button ${empty > 1 ? 'items are' : 'item is'} empty.` });
    const noVid = ws.filter((w) => w.type === 'vreviews' && (w.props.items || []).some((it: any) => !String(it.url || '').trim())).length;
    if (noVid) out.push({ level: 'warn', text: 'A video review block has a card without a video link.' });
    const sample = ws.filter((w) => w.type === 'review' || w.type === 'reviews').length;
    if (sample) out.push({ level: 'warn', text: 'The page has review blocks. Make sure they hold real customer reviews, not the sample ones.' });
  }
  if (!String(meta.seo_title || '').trim()) out.push({ level: 'warn', text: 'No search title (SEO title).' });
  if (!String(meta.seo_description || '').trim()) out.push({ level: 'warn', text: 'No search description.' });
  return out;
}
