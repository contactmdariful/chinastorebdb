import { supabase } from '@/integrations/supabase/client';
import type { ProductVariant, ProductWithDetails } from '@/types/database';

export type VariantInput = { size_id: string | null; color_id: string | null; stock: number; image_url?: string | null; price?: number | null; compare_price?: number | null; weight_g?: number | null };

// Preserve inventory row identities; unchanged stock must never overwrite checkout changes.
export function variantChanges(existing: ProductVariant[], next: VariantInput[]) {
  const sameOption = (a: VariantInput, b: VariantInput) => a.size_id === b.size_id && a.color_id === b.color_id;
  return {
    removed: existing.filter(old => !next.some(row => sameOption(old, row))).map(row => row.id),
    inserted: next.filter(row => !existing.some(old => sameOption(old, row))),
    updated: next.flatMap(row => {
      const old = existing.find(old => sameOption(old, row));
      if (!old) return [];
      const patch: Partial<VariantInput> = {};
      if (old.stock !== row.stock) patch.stock = row.stock;
      if ((old.image_url || null) !== (row.image_url || null)) patch.image_url = row.image_url || null;
      for (const key of ['price', 'compare_price', 'weight_g'] as const) {
        const was = old[key] == null ? null : Number(old[key]);
        const now = row[key] == null ? null : Number(row[key]);
        if (was !== now) patch[key] = now;
      }
      return Object.keys(patch).length ? [{ id: old.id, patch }] : [];
    }),
  };
}

export async function saveProductRelations(id: string, original: ProductWithDetails | null | undefined, next: {
  variants: VariantInput[];
  categories: string[];
  images: { url: string; alt: string }[];
  specs: { spec_key: string; spec_value: string; sort_order: number }[];
}) {
  const checked = async (request: PromiseLike<{ error: { message: string } | null }>) => {
    const { error } = await request;
    if (error) throw new Error(error.message);
  };
  const changes = variantChanges(original?.variants ?? [], next.variants);
  // Independent relation groups run concurrently; each group's deletes finish before inserts.
  await Promise.all([
    (async () => {
      if (changes.removed.length) await checked(supabase.from('product_variants').delete().in('id', changes.removed));
      for (const row of changes.updated) await checked(supabase.from('product_variants').update(row.patch).eq('id', row.id));
      if (changes.inserted.length) await checked(supabase.from('product_variants').insert(changes.inserted.map(row => ({ ...row, product_id: id }))));
    })(),
    (async () => {
      const old = original?.categories.map(row => row.id) ?? [];
      const removed = old.filter(value => !next.categories.includes(value));
      const added = next.categories.filter(value => !old.includes(value));
      if (removed.length) await checked(supabase.from('product_categories').delete().eq('product_id', id).in('category_id', removed));
      if (added.length) await checked(supabase.from('product_categories').insert(added.map(category_id => ({ product_id: id, category_id }))));
    })(),
    (async () => {
      const old = [...(original?.images ?? [])].sort((a, b) => a.sort_order - b.sort_order).map(row => ({ url: row.image_url, alt: row.alt_text || '' }));
      if (JSON.stringify(old) === JSON.stringify(next.images)) return;
      await checked(supabase.from('product_images').delete().eq('product_id', id));
      if (next.images.length) await checked(supabase.from('product_images').insert(next.images.map((row, sort_order) => ({ product_id: id, image_url: row.url, alt_text: row.alt || null, sort_order }))));
    })(),
    (async () => {
      const old = [...(original?.specifications ?? [])].sort((a, b) => a.sort_order - b.sort_order).map(({ spec_key, spec_value }, sort_order) => ({ spec_key, spec_value, sort_order }));
      if (JSON.stringify(old) === JSON.stringify(next.specs)) return;
      await checked(supabase.from('product_specifications').delete().eq('product_id', id));
      if (next.specs.length) await checked(supabase.from('product_specifications').insert(next.specs.map(row => ({ ...row, product_id: id }))));
    })(),
  ]);
}