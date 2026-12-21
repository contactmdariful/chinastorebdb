import { supabase } from '@/integrations/supabase/client';

export interface Suggestion { id: string; name: string; slug: string; price: number; comparePrice: number | null; image: string | null }

export const SUGGEST_MIN_CHARS = 2;
const SHOWN = 6;

/** Best matches first: names that start with the typed text, then names with a word that starts with it, then the rest. */
export function rankSuggestions<T extends { name: string }>(rows: T[], q: string): T[] {
  const needle = q.trim().toLowerCase();
  const score = (name: string) => {
    const n = name.toLowerCase();
    if (n.startsWith(needle)) return 0;
    if (n.split(/[\s|,()/-]+/).some((w) => w.startsWith(needle))) return 1;
    return 2;
  };
  return rows.map((r, i) => ({ r, i, s: score(r.name) })).sort((a, b) => a.s - b.s || a.i - b.i).map((x) => x.r);
}

/** A few active products whose name contains the text (the same rule the shop search uses). */
export async function fetchSuggestions(q: string, signal?: AbortSignal): Promise<Suggestion[]> {
  const text = q.trim();
  if (text.length < SUGGEST_MIN_CHARS) return [];
  let query = supabase.from('products')
    .select('id,name_en,slug,price,compare_price,product_images(image_url,sort_order)')
    .eq('is_active', true)
    .ilike('name_en', `%${text.replace(/[\\%_]/g, '\\$&')}%`)
    .order('created_at', { ascending: false })
    .order('sort_order', { referencedTable: 'product_images', ascending: true })
    .limit(1, { referencedTable: 'product_images' })
    .limit(24);
  if (signal) query = query.abortSignal(signal);
  const { data, error } = await query;
  if (error) throw error;
  const rows = ((data || []) as any[]).map((p): Suggestion => ({
    id: p.id, name: String(p.name_en).split(/\s+\|\s+/)[0], slug: p.slug, price: Number(p.price),
    comparePrice: p.compare_price == null ? null : Number(p.compare_price),
    image: [...(p.product_images || [])].sort((a: any, b: any) => (a.sort_order ?? 0) - (b.sort_order ?? 0))[0]?.image_url ?? null,
  }));
  return rankSuggestions(rows, text).slice(0, SHOWN);
}
