import { supabase } from '@/integrations/supabase/client';

import type { PageContent } from '@/lib/lp/model';

export interface LandingPage {
  id: string; slug: string; title: string; product_id: string | null; template_key: string;
  mode: 'builder' | 'html'; status: 'draft' | 'published' | 'scheduled';
  /** UTC time a scheduled page goes live; `live` = visitors can see it now; `deleted_at` is set for pages in the trash. */
  publish_at?: string | null; live?: boolean; deleted_at?: string | null;
  seo_title: string | null; seo_description: string | null; og_image: string | null; noindex: boolean;
  views: number; updated_at: string; content?: PageContent; custom_html?: string | null; custom_css?: string | null;
}

export interface LandingSettings {
  stickyBar: { enabled: boolean; label: string };
  floating: { whatsapp: string; call: string; message: string; mobile: boolean; desktop: boolean };
  keepCart: boolean; autoEvents?: boolean; defaultOg: string; defaultButton: string;
}
export interface LandingRevision { id: string; title: string; status: string; created_at: string; by: string | null }
export interface LandingBlock { id: string; name: string; section: any; created_at: string }
export interface LandingStat { id: string; title: string; slug: string; live: boolean; views: number; orders: number; cancelled: number; delivered: number; revenue: number; conversion: number | null; ab_slug?: string | null; ab_share?: number; ab_started_at?: string | null }

export interface LandingProduct {
  id: string; slug: string | null; name_en: string; price: number; compare_price: number | null;
  quantity_tiers: { qty: number; price: number }[]; images: { image_url: string }[] | string[];
}

async function call<T>(body: Record<string, unknown>): Promise<T> {
  const { data, error } = await supabase.functions.invoke('landing-pages', { body });
  if (error) {
    let msg = error.message;
    try { const j = await (error as any).context?.json?.(); if (j?.error) msg = j.error; } catch { /* keep message */ }
    throw new Error(msg);
  }
  return data as T;
}

export const landingApi = {
  get: (slug: string) => call<{ page: LandingPage; product: LandingProduct | null; products?: LandingProduct[]; settings?: LandingSettings }>({ action: 'get', slug }),
  /** The page chosen for the main domain "/"; `page` is null when none is chosen or it is not live. */
  home: () => call<{ page: LandingPage | null; product?: LandingProduct | null; products?: LandingProduct[]; settings?: LandingSettings }>({ action: 'home' }),
  setHome: (id: string) => call<{ home_id: string | null }>({ action: 'home_set', id }),
  view: (slug: string) => call<{ ok: boolean }>({ action: 'view', slug }).catch(() => undefined),
  list: (trash = false) => call<{ pages: LandingPage[]; home_id?: string | null }>({ action: 'list', trash }),
  load: (id: string) => call<{ page: LandingPage }>({ action: 'load', id }),
  save: (p: Partial<LandingPage> & { title: string }) => call<{ page: LandingPage }>({ action: 'save', ...p }),
  /** Moves the page to the trash. */
  remove: (id: string) => call<{ ok: boolean }>({ action: 'delete', id }),
  restore: (id: string) => call<{ ok: boolean }>({ action: 'restore', id }),
  purge: (id: string) => call<{ ok: boolean }>({ action: 'purge', id }),
  duplicate: (id: string) => call<{ page: LandingPage }>({ action: 'duplicate', id }),
  revisions: (id: string) => call<{ revisions: LandingRevision[] }>({ action: 'revisions', id }),
  revision: (revision_id: string) => call<{ revision: { id: string; title: string; content: PageContent; custom_html: string | null; custom_css: string | null } }>({ action: 'revision', revision_id }),
  blocks: () => call<{ blocks: LandingBlock[] }>({ action: 'blocks_list' }),
  saveBlock: (name: string, section: unknown) => call<{ blocks: LandingBlock[] }>({ action: 'block_save', name, section }),
  deleteBlock: (id: string) => call<{ blocks: LandingBlock[] }>({ action: 'block_delete', id }),
  stats: (days: number) => call<{ days: number; pages: LandingStat[] }>({ action: 'stats', days }),
  /** Start / change an A/B test (`ab_share` % of visitors see `ab_slug`), or stop it with an empty slug. */
  abSave: (id: string, ab_slug: string, ab_share: number) => call<{ ok: boolean }>({ action: 'ab_save', id, ab_slug, ab_share }),
  settings: () => call<{ settings: LandingSettings }>({ action: 'settings_get' }),
  saveSettings: (settings: LandingSettings) => call<{ settings: LandingSettings }>({ action: 'settings_save', settings }),
};
export const uid = (): string => Math.random().toString(36).slice(2, 9);
