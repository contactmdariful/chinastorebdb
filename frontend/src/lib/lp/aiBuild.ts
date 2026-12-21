import type { CopyA, CopyB } from '@/lib/landingAi';
import { LP_ICON_NAMES } from './icons';
import { box, card, cl, contentFromTemplate, CTA, footer, H, heroSplit, IMG, orderSection, sc, T, TRUST, wd } from './presets';
import type { PageContent, Section } from './model';

const icon = (n: string, fallback: string) => (LP_ICON_NAMES.includes(n) ? n : fallback);
const chunk = <T,>(a: T[], n: number): T[][] => Array.from({ length: Math.ceil(a.length / n) }, (_, i) => a.slice(i * n, i * n + n));

/**
 * Lays the AI's copy out on a page. The AI only supplies words; the layout, colours and widgets come from the chosen
 * template's theme and the same building blocks the templates use, so the result is always a normal editable page.
 * Reviews are never invented: add real ones afterwards.
 */
export function pageFromCopy(a: CopyA, b: CopyB, templateKey = 'classic'): PageContent {
  const base = contentFromTemplate(templateKey);
  const s: Section[] = [];
  s.push(heroSplit({ badge: a.badge || undefined, title: a.headline, text: a.subheadline }));
  const trust = (a.trust?.length ? a.trust : TRUST.map((t) => t.text)).slice(0, 4);
  s.push(sc([cl(12, [wd('icon-list', { items: trust.map((text) => ({ text })), icon: 'CheckCircle2' }, {})])], { padT: 20, padB: 20, bg: 'surface' }, { maxW: 760, name: 'Trust' }));

  for (const row of chunk(a.benefits ?? [], 3)) {
    s.push(sc(row.map((x) => cl(Math.floor(12 / row.length), [box(icon(x.icon, 'Sparkles'), x.title, x.text)], card())), { padT: 28, padB: 28 }, { gap: 20, name: 'Benefits' }));
  }
  if (a.features?.length) {
    s.push(sc([
      cl(5, [IMG(1, { shadow: 2 }, { ratio: '1/1' })], {}, 'center'),
      cl(7, [H('কেন এটি আলাদা', { align: 'left' }), ...a.features.slice(0, 6).map((f) => box('CheckCircle2', f.title, f.text, { layout: 'row' }))], {}, 'center'),
    ], { padT: 44, padB: 44, bg: 'surface' }, { name: 'Features', reverseM: false }));
  }
  if (a.offer_line || a.urgency_line) {
    s.push(sc([cl(12, [
      ...(a.offer_line ? [H(a.offer_line, { size: 30 })] : []),
      ...(a.urgency_line ? [T(a.urgency_line)] : []),
      wd('countdown', { hours: 24 }, { align: 'center' }), CTA(a.cta || undefined),
    ])], { padT: 44, padB: 44 }, { maxW: 760, name: 'Offer' }));
  }
  if (b.steps?.length) {
    s.push(sc([cl(12, [H('কীভাবে অর্ডার করবেন'), ...[wd('icon-list', { items: b.steps.map((x) => ({ text: `${x.title}: ${x.text}` })), icon: 'CheckCircle2' })]])], { padT: 40, padB: 40, bg: 'surface' }, { maxW: 760, name: 'Steps' }));
  }
  if (b.faq?.length) {
    s.push(sc([cl(12, [H('সচরাচর জিজ্ঞাসা'), wd('faq', { items: b.faq.map((f) => ({ q: f.q, a: f.a })) })])], { padT: 40, padB: 40 }, { maxW: 760, name: 'FAQ' }));
  }
  if (b.closing_title) {
    s.push(sc([cl(12, [H(b.closing_title), ...(b.closing_text ? [T(b.closing_text)] : []), CTA(a.cta || undefined)])], { padT: 40, padB: 40, bg: 'surface' }, { maxW: 700, name: 'Closing' }));
  }
  s.push(orderSection(), footer());
  return { ...base, sections: s };
}
