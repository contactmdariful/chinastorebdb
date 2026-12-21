import { supabase } from '@/integrations/supabase/client';
import { viaBoot } from '@/lib/storefrontBoot';
import type { Category, CategoryType } from '@/types/database';

// Share only the in-flight public read, never another user/session's cached data.
let pending: Promise<Category[]> | undefined;

export function readActiveCategories(): Promise<Category[]> {
  if (pending) return pending;
  pending = (async () => {
    try {
      return await viaBoot('categories', async () => {
        const { data, error } = await supabase.from('categories')
          .select('id, name_en, slug, type, parent_id, image_url, is_active, sort_order, created_at, updated_at, seo_title, seo_description, short_description')
          .eq('is_active', true).order('sort_order', { ascending: true });
        if (error) throw error;
        return (data ?? []) as Category[];
      });
    } finally {
      pending = undefined;
    }
  })();
  return pending;
}

export function groupCategories(categories: readonly Category[]) {
  const grouped: Record<CategoryType, Category[]> = {
    gender: [], product_type: [], season: [], occasion: [],
  };
  for (const category of categories) {
    grouped[category.type]?.push(category);
  }
  return grouped;
}

export function categoryTree(categories: readonly Category[]) {
  return categories.filter(c => !c.parent_id).map(parent => ({
    ...parent, children: categories.filter(c => c.parent_id === parent.id),
  }));
}