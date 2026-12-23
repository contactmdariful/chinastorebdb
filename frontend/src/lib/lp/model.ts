/** Landing page model: a page is sections, a section is columns, a column is widgets. Everything is plain JSON. */
export type WidgetType =
  | 'heading' | 'text' | 'image' | 'video' | 'button' | 'icon-box' | 'icon-list' | 'gallery' | 'review' | 'faq'
  | 'price' | 'countdown' | 'badge' | 'spacer' | 'divider' | 'compare' | 'checkout' | 'html'
  | 'slider' | 'reviews' | 'marquee' | 'stockbar' | 'table' | 'pricetiles' | 'cards' | 'matrix'
  | 'counter' | 'steps' | 'tabs' | 'popup' | 'vreviews';

/** Colour value: a hex / rgba string, or a theme token (see TOKENS). */
export interface Style {
  color?: string; size?: number; weight?: number; align?: 'left' | 'center' | 'right'; italic?: boolean;
  lineHeight?: number; letterSpacing?: number; font?: 'inherit' | 'hind' | 'serif' | 'sans' | 'display' | 'anek' | 'tiro' | 'galada' | 'mina' | 'lalsalu';
  bg?: string; bgImage?: string; bgBlur?: number; gap?: number; overlay?: number; // overlay 0-90 (% black) over a background image
  padT?: number; padR?: number; padB?: number; padL?: number; marT?: number; marB?: number;
  radius?: number; borderW?: number; borderColor?: string; shadow?: 0 | 1 | 2 | 3;
  maxW?: number; hide?: boolean; minH?: number;
  /** Colours a widget, column or section can override for everything inside it (theme colours are the defaults). */
  accent?: string; accentText?: string; surface?: string;
  /** Column width (of 12) and gallery columns: they can differ per device too. */
  span?: number; cols?: number;
  /** Shape of an image / video / slide (e.g. "1/1", "16/9") and icon-box direction; both can differ per device. */
  ratio?: string; layout?: 'row' | 'stack'; opacity?: number;
  /** Gradient background (or text colour with `textGrad`). With a background image it becomes the overlay. */
  gradA?: string; gradB?: string; gradC?: string; gradAngle?: number; gradType?: 'linear' | 'radial'; textGrad?: boolean;
  /** Motion: entrance animation, endless effect and hover effect. */
  anim?: 'fade' | 'up' | 'down' | 'left' | 'right' | 'zoom' | 'flip' | 'bounce' | 'blur' | 'rise' | 'rotate'; animDur?: number; animDelay?: number;
  /** Items inside a list-like widget (cards, points, gallery, steps …) come in one after another. */
  stagger?: boolean;
  /** A background image stays still while the page scrolls (desktop; phones scroll it normally). */
  parallax?: boolean;
  loop?: 'pulse' | 'float' | 'shake' | 'glow' | 'swing' | 'spin' | 'cta' | 'heartbeat' | 'wobble'; hover?: 'lift' | 'scale' | 'glow' | 'tilt' | 'shine';
  /** Section background pattern: `hero` (soft glows, brushed steel, dots, faint rack outline), `dots`, `load` (ruler ticks), `offer` (glow + dots). */
  deco?: 'hero' | 'dots' | 'load' | 'offer';
  /** Per-device overrides. Desktop is the base style; `t` applies to tablets (720-1023px) and `m` to phones (under 720px) only. */
  t?: Omit<Style, 't' | 'm'>; m?: Omit<Style, 't' | 'm'>;
}
export type Device = 'desktop' | 'tablet' | 'mobile';

export interface Widget { id: string; type: WidgetType; props: Record<string, any>; style: Style }
export interface Column { id: string; span: number; valign?: 'start' | 'center' | 'end'; widgets: Widget[]; style: Style }
export interface Section {
  id: string; name?: string; columns: Column[]; style: Style;
  /** Content width in px (0 = full width), gap between columns in px, show columns in reverse order on mobile. */
  maxW: number; gap: number; reverseM?: boolean;
}

export interface LandingTheme {
  bg: string; surface: string; text: string; muted: string; accent: string; accentText: string; deep: string;
  font: 'hind' | 'serif' | 'sans' | 'display' | 'anek' | 'tiro' | 'galada' | 'mina' | 'lalsalu'; radius: number; dark?: boolean;
}

export interface PageContent { v: 2; theme: LandingTheme; sections: Section[]; /** Whole-page background (colour, gradient or image). */ pageStyle?: Style; /** Extra products the buyer can choose instead of the page's own (package list). */ productIds?: string[] }

export const TOKENS = ['bg', 'surface', 'text', 'muted', 'accent', 'accentText', 'deep', 'white', 'black'] as const;
export type Token = (typeof TOKENS)[number];

export const uid = () => Math.random().toString(36).slice(2, 9);

export const WIDGET_LABELS: Record<WidgetType, string> = {
  heading: 'Heading', text: 'Text', image: 'Image', video: 'Video', button: 'Button', 'icon-box': 'Icon box', 'icon-list': 'Icon list',
  gallery: 'Gallery', review: 'Review', faq: 'FAQ', price: 'Price', countdown: 'Countdown', badge: 'Badge', spacer: 'Spacer',
  divider: 'Divider', compare: 'Before / After', checkout: 'Order form', html: 'Custom HTML',
  slider: 'Image slider', reviews: 'Reviews', marquee: 'Scrolling text', stockbar: 'Stock bar', table: 'Table', pricetiles: 'Price tiles', cards: 'Photo cards', matrix: 'Comparison table',
  counter: 'Number counter', steps: 'Steps / timeline', tabs: 'Tabs', popup: 'Popup offer', vreviews: 'Video reviews',
};

export const isV2 = (c: any): c is PageContent => !!c && c.v === 2 && Array.isArray(c.sections);

export function findWidget(c: PageContent, id: string) {
  for (const s of c.sections) for (const col of s.columns) {
    const i = col.widgets.findIndex((w) => w.id === id);
    if (i >= 0) return { section: s, column: col, widget: col.widgets[i], index: i };
  }
  return null;
}
export function findColumn(c: PageContent, id: string) {
  for (const s of c.sections) { const i = s.columns.findIndex((x) => x.id === id); if (i >= 0) return { section: s, column: s.columns[i], index: i }; }
  return null;
}
export const findSection = (c: PageContent, id: string) => c.sections.find((s) => s.id === id) ?? null;
