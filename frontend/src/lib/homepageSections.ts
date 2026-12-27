import type { Json } from '@/integrations/supabase/types';

/** Where a banner shows. home_hero is the slider at the top (every banner made before placements existed). */
export const HERO_PLACEMENT = 'home_hero';
export const BANNER_PLACEMENTS = [
  { value: HERO_PLACEMENT, label: 'Home slider (top of the home page)' },
  { value: 'home_strip', label: 'Home banner row 1' },
  { value: 'home_strip_2', label: 'Home banner row 2' },
] as const;
export const bannerPlacementLabel = (value?: string | null) => BANNER_PLACEMENTS.find((p) => p.value === (value || HERO_PLACEMENT))?.label ?? value ?? '';

/** Rows an admin adds to the home page, next to the built-in ones (slider, featured, new arrivals). */
export type CustomSectionType = 'category_products' | 'banner_row' | 'rich_text';

export const CUSTOM_SECTION_TYPES: Array<{ value: CustomSectionType; label: string; hint: string }> = [
  { value: 'category_products', label: 'Category products', hint: 'Shows 8 products of one category.' },
  { value: 'banner_row', label: 'Banner row', hint: 'Shows the banners you give that placement, 1 to 3 in a row.' },
  { value: 'rich_text', label: 'Text block', hint: 'A heading, a short text and an optional button.' },
];

export interface SectionSettings {
  type?: CustomSectionType;
  category_slug?: string;
  category_id?: string | null;
  placement?: string;
  columns?: number;
  body?: string;
  button_label?: string;
  button_url?: string;
}

export function sectionSettings(section: { settings: Json | null | undefined }): SectionSettings | null {
  const s = section.settings;
  return s && typeof s === 'object' && !Array.isArray(s) ? (s as SectionSettings) : null;
}

export function sectionType(section: { settings: Json | null | undefined }): CustomSectionType | null {
  const t = sectionSettings(section)?.type;
  return t === 'category_products' || t === 'banner_row' || t === 'rich_text' ? t : null;
}

/** Banner columns: 1 to 3 (anything else = 1). */
export const bannerColumns = (settings: SectionSettings | null) => {
  const n = Number(settings?.columns);
  return n === 2 || n === 3 ? n : 1;
};

/** A link an admin typed: our own paths or http(s) only (never javascript:). */
export function safeLink(url?: string | null): string | null {
  const u = (url || '').trim();
  if (!u) return null;
  if (u.startsWith('/') && !u.startsWith('//')) return u;
  return /^https?:\/\//i.test(u) ? u : null;
}
