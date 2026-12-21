import createDOMPurify, { type DOMPurify as Purifier } from 'dompurify';

/**
 * Sanitizer for products.description_html, shared by the admin editor (before
 * saving) and the product page (before rendering). It allows only what the
 * TipTap editor produces. A private DOMPurify instance keeps these hooks away
 * from the other DOMPurify users in the app (CMS pages etc.).
 */

const ALLOWED_TAGS = [
  'p', 'br', 'h2', 'h3', 'h4', 'strong', 'b', 'em', 'i', 'u', 's', 'del', 'span', 'mark',
  'ul', 'ol', 'li', 'blockquote', 'hr', 'a', 'img', 'figure', 'div', 'iframe',
  'table', 'colgroup', 'col', 'thead', 'tbody', 'tr', 'th', 'td',
];

const ALLOWED_ATTR = [
  'href', 'target', 'rel', 'src', 'alt', 'title', 'width', 'height', 'style',
  'colspan', 'rowspan', 'colwidth', 'allow', 'allowfullscreen', 'frameborder', 'loading',
  'data-align', 'data-width', 'data-spacer', 'data-video', 'data-color', 'data-type',
];

/** Only embeds from these players are kept. */
const IFRAME_SRC = [
  /^https:\/\/www\.youtube(?:-nocookie)?\.com\/embed\/[A-Za-z0-9_-]{6,20}(?:\?[\w=&%-]*)?$/,
  /^https:\/\/www\.facebook\.com\/plugins\/video\.php\?[\w=&%.:/-]+$/,
];

const COLOR = /^(#[0-9a-f]{3,8}|rgba?\(\s*\d{1,3}\s*,\s*\d{1,3}\s*,\s*\d{1,3}\s*(,\s*(0|1|0?\.\d+)\s*)?\))$/i;
const STYLE_RULES: Record<string, RegExp> = {
  color: COLOR,
  'background-color': COLOR,
  'text-align': /^(left|center|right|justify)$/,
  'font-size': /^(0\.875|1|1\.25|1\.5)em$/,
  // Pasted Google Docs / Word HTML marks bold/italic with styles, not tags.
  'font-weight': /^(bold|bolder|normal|[1-9]00)$/,
  'font-style': /^(italic|normal)$/,
  'text-decoration': /^(underline|line-through|none)$/,
};

const ATTR_VALUES: Record<string, RegExp> = {
  'data-align': /^(left|center|full)$/,
  'data-width': /^(50|75|100)$/,
  'data-spacer': /^(sm|md|lg)$/,
  'data-video': /^(youtube|facebook)$/,
  'data-type': /^(spacer|video)$/,
  target: /^_blank$/,
  'data-color': COLOR,
};

function cleanStyle(style: string): string {
  return style.split(';').map(rule => {
    const at = rule.indexOf(':');
    if (at < 0) return null;
    const name = rule.slice(0, at).trim().toLowerCase();
    const value = rule.slice(at + 1).trim();
    return STYLE_RULES[name]?.test(value) ? `${name}: ${value}` : null;
  }).filter(Boolean).join('; ');
}

let purifier: Purifier | null = null;

function instance(): Purifier {
  if (purifier) return purifier;
  const p = createDOMPurify(window);
  p.addHook('uponSanitizeAttribute', (node, data) => {
    const name = data.attrName;
    if (name === 'style') {
      const cleaned = cleanStyle(data.attrValue);
      if (cleaned) data.attrValue = cleaned; else data.keepAttr = false;
      return;
    }
    const pattern = ATTR_VALUES[name];
    if (pattern && !pattern.test(data.attrValue)) { data.keepAttr = false; return; }
    if (name === 'src' && node.nodeName === 'IMG' && !/^https:\/\//i.test(data.attrValue)) data.keepAttr = false;
    if (name === 'href' && !/^(https?:|mailto:|tel:|\/|#)/i.test(data.attrValue)) data.keepAttr = false;
  });
  p.addHook('afterSanitizeAttributes', (node) => {
    const el = node as Element;
    if (el.nodeName === 'IFRAME') {
      const src = el.getAttribute('src') || '';
      if (!IFRAME_SRC.some(re => re.test(src))) { el.remove(); return; }
      el.setAttribute('loading', 'lazy');
      el.setAttribute('allowfullscreen', 'true');
      el.setAttribute('allow', 'accelerometer; encrypted-media; gyroscope; picture-in-picture; web-share');
      el.removeAttribute('style');
    }
    if (el.nodeName === 'IMG' && !el.getAttribute('src')) { el.remove(); return; }
    if (el.nodeName === 'A') {
      if (el.getAttribute('target') === '_blank') el.setAttribute('rel', 'noopener noreferrer nofollow');
      else el.removeAttribute('rel');
    }
  });
  purifier = p;
  return p;
}

/** Sanitize editor HTML. Used before saving and before every render. */
export function sanitizeDescriptionHtml(html: string | null | undefined): string {
  if (!html || typeof window === 'undefined') return '';
  return instance().sanitize(html, {
    ALLOWED_TAGS, ALLOWED_ATTR,
    ALLOW_DATA_ATTR: false,
    ADD_TAGS: ['iframe'],
    // URL schemes for href/src are restricted by the hooks above.
  }) as string;
}

/** True when the editor produced something visible (text, image, video or table). */
export function hasDescriptionContent(html: string | null | undefined): boolean {
  if (!html) return false;
  if (/<(img|iframe|table|hr)\b/i.test(html)) return true;
  return html.replace(/<[^>]*>/g, '').replace(/&nbsp;/g, ' ').trim().length > 0;
}

/**
 * Product-page HTML: sanitized, images lazy and async, tables wrapped so they
 * scroll sideways on phones instead of widening the page.
 */
export function renderDescriptionHtml(html: string | null | undefined): string {
  const clean = sanitizeDescriptionHtml(html);
  if (!clean) return '';
  const doc = new DOMParser().parseFromString(`<body>${clean}</body>`, 'text/html');
  doc.body.querySelectorAll('img').forEach(img => {
    img.setAttribute('loading', 'lazy');
    img.setAttribute('decoding', 'async');
  });
  doc.body.querySelectorAll('table').forEach(table => {
    if (table.parentElement?.classList.contains('rd-table-scroll')) return;
    const wrap = doc.createElement('div');
    wrap.className = 'rd-table-scroll';
    table.replaceWith(wrap);
    wrap.append(table);
  });
  return doc.body.innerHTML;
}

/** Plain text for meta descriptions when only the rich description exists. */
export function descriptionPlainText(html: string | null | undefined): string {
  return (html || '').replace(/<[^>]+>/g, ' ').replace(/&nbsp;/g, ' ').replace(/\s+/g, ' ').trim();
}

/**
 * description_html is written only when the editor changed it (or it already had a
 * value), so saving other fields never converts a legacy-only description.
 */
export function descriptionHtmlUpdate(next: string, saved: string | null | undefined): { description_html?: string | null } {
  const clean = sanitizeDescriptionHtml(next);
  const value = hasDescriptionContent(clean) ? clean : null;
  if (value === (saved || null)) return {};
  return { description_html: value };
}

const HTML_TAG = /<\/?(?:h[1-6]|p|br|hr|div|span|strong|b|em|i|u|s|del|mark|ul|ol|li|table|thead|tbody|tr|th|td|img|a|blockquote|figure|iframe)\b[^>]*>/i;

function decodeEntities(text: string): string {
  return text.replace(/&lt;/g, '<').replace(/&gt;/g, '>').replace(/&quot;/g, '"')
    .replace(/&#39;/g, "'").replace(/&nbsp;/g, '\u00a0').replace(/&amp;/g, '&');
}

export type ProductDescription =
  | { kind: 'html'; html: string }
  | { kind: 'text'; text: string }
  | { kind: 'empty' };

/**
 * Product page Description tab.
 * - Uses description_html when it has content, otherwise the legacy description.
 * - HTML that was pasted as text (escaped `&lt;h2&gt;`, or tags typed inside a
 *   plain paragraph) is decoded first so the tags render instead of showing.
 * - Anything with HTML tags renders as sanitized HTML; plain text keeps its
 *   line breaks (rendered with white-space: pre-line).
 */
export function productDescription(descriptionHtml: string | null | undefined, legacy: string | null | undefined): ProductDescription {
  let source = hasDescriptionContent(descriptionHtml) ? String(descriptionHtml) : String(legacy ?? '');
  source = source.replace(/<!--[\s\S]*?-->/g, '').trim();
  if (!source) return { kind: 'empty' };
  const normaliseTags = (html: string) => html
    // Keep block structure for tags outside the allowlist instead of merging text.
    .replace(/<(\/?)h1(\s|>)/gi, '<$1h2$2').replace(/<(\/?)h[56](\s|>)/gi, '<$1h4$2')
    .replace(/<(\/?)(?:section|article|header|footer|main)(\s|>)/gi, '<$1div$2');

  if (typeof window !== 'undefined') {
    // Tags shown as text: the visible text itself is HTML source.
    const visible = new DOMParser().parseFromString(`<body>${source}</body>`, 'text/html').body.textContent ?? '';
    if (HTML_TAG.test(visible)) source = visible.trim();
  }
  if (!HTML_TAG.test(source) && HTML_TAG.test(decodeEntities(source))) source = decodeEntities(source);

  if (HTML_TAG.test(source)) {
    const html = renderDescriptionHtml(normaliseTags(source));
    return hasDescriptionContent(html) ? { kind: 'html', html } : { kind: 'empty' };
  }
  const text = decodeEntities(source).replace(/\r\n?/g, '\n').trim();
  return text ? { kind: 'text', text } : { kind: 'empty' };
}
