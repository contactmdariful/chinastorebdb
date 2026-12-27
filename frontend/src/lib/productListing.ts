import { supabase } from '@/integrations/supabase/client';
import type { ProductWithDetails } from '@/types/database';

export const PRODUCT_PAGE_SIZE = 16;
export type ProductSort = 'newest' | 'price_low' | 'price_high' | 'name_asc';
export interface ListingFilters {
  featured?: boolean;
  limit?: number;
  categorySlug?: string;
  categoryGroups?: string[][];
  brandSlug?: string;
  brandIds?: string[];
  search?: string;
  priceRange?: [number, number];
  sort?: ProductSort;
}

const listingColumns = `
    id, name_en, slug, price, compare_price, sku, free_shipping,
    video_url, is_active, is_featured, brand_id, created_at, updated_at,
    product_images (id, product_id, image_url, alt_text, sort_order),
    product_variants (
      id, product_id, size_id, color_id, stock, sku_suffix, image_url, price, compare_price, weight_g,
      size:sizes(id, name, sort_order), color:colors(id, name, hex_code)
    ),
    product_categories (category_id, categories (id, name_en, slug, type, parent_id))
  `;

function listingQuery(filters: ListingFilters = {}, paged = false) {
  const groups = [...(filters.categoryGroups || []), ...(filters.categorySlug ? [[filters.categorySlug]] : [])]
    .filter(group => group.length > 0);
  // Filter-only aliases leave the complete categories/variants used by cart
  // selection intact. Inner joins filter parent products before pagination.
  const joins = groups.map((_, index) =>
    `filter${index}:product_categories!inner(categories!inner(slug))`);
  if (filters.brandSlug) joins.push('brandFilter:brands!inner(slug)');
  let query = supabase.from('products').select(
    [listingColumns, ...joins].join(','), paged ? { count: 'exact' } : undefined,
  ).eq('is_active', true)
    .order('sort_order', { referencedTable: 'product_images', ascending: true })
    .limit(1, { referencedTable: 'product_images' });
  groups.forEach((slugs, index) => { query = query.in(`filter${index}.categories.slug`, slugs); });
  if (filters.brandSlug) query = query.eq('brandFilter.slug', filters.brandSlug);
  if (filters.brandIds?.length) query = query.in('brand_id', filters.brandIds);
  if (filters.search) query = query.ilike('name_en', `%${filters.search.replace(/[\\%_]/g, '\\$&')}%`);
  if (filters.priceRange) query = query.gte('price', filters.priceRange[0]).lte('price', filters.priceRange[1]);
  if (filters?.featured) query = query.eq('is_featured', true);
  const sort = filters.sort || 'newest';
  query = query.order(sort === 'name_asc' ? 'name_en' : sort === 'newest' ? 'created_at' : 'price', {
    ascending: sort === 'name_asc' || sort === 'price_low',
  }).order('id', { ascending: true });
  return query;
}

function mapProducts(data: any[]): ProductWithDetails[] {
  // List cards only use the first gallery image. Keep every variant and
  // category for color selection, stock, filters and direct checkout.
  return data.map((product: any): ProductWithDetails => ({
    ...Object.fromEntries(Object.entries(product).filter(([key]) => !/^filter\d+$|^brandFilter$/.test(key))),
    description_en: null,
    cost_price: null,
    images: product.product_images || [],
    variants: product.product_variants || [],
    categories: product.product_categories?.map((pc: any) => pc.categories).filter(Boolean) || [],
    specifications: [],
  } as ProductWithDetails));
}

export async function fetchProductListing(filters?: ListingFilters) {
  let query = listingQuery(filters);
  if (filters?.limit) query = query.limit(filters.limit);
  const { data, error } = await query;
  if (error) throw error;
  return mapProducts(data || []);
}

export async function fetchProductPage(filters: ListingFilters, page: number, signal?: AbortSignal) {
  const start = Math.max(0, Math.floor(page)) * PRODUCT_PAGE_SIZE;
  let query = listingQuery(filters, true).range(start, start + PRODUCT_PAGE_SIZE - 1);
  if (signal) query = query.abortSignal(signal);
  const { data, count, error } = await query;
  if (error) throw error;
  return { products: mapProducts(data || []), total: count || 0 };
}

export async function fetchProductPriceBounds() {
  const [low, high] = await Promise.all([
    supabase.from('products').select('price').eq('is_active', true).order('price', { ascending: true }).limit(1),
    supabase.from('products').select('price').eq('is_active', true).order('price', { ascending: false }).limit(1),
  ]);
  if (low.error) throw low.error;
  if (high.error) throw high.error;
  return { min: Math.floor(low.data?.[0]?.price ?? 0), max: Math.ceil(high.data?.[0]?.price ?? 5000) };
}