import { useState } from 'react';
import { useQueries } from '@tanstack/react-query';
import { productDetailQuery } from '@/lib/productDetailQuery';

export interface PackageSource { id: string; slug: string | null; name_en: string; price: number; compare_price: number | null; images?: unknown[] }

/**
 * The package list of a landing page. All products are loaded up front, so choosing one is instant and the order form
 * keeps what the buyer typed. `selected` is undefined only while nothing is loaded (the caller falls back to the page's product).
 */
export function usePackageProducts(list: PackageSource[], mainId?: string | null) {
  const [picked, setPicked] = useState<string | null>(null);
  const results = useQueries({ queries: list.map((p) => ({ ...productDetailQuery(p.slug || ''), enabled: !!p.slug })) });
  const loaded = results.map((r) => r.data as any).filter(Boolean);
  const wanted = list.some((p) => p.id === picked) ? picked : list.some((p) => p.id === mainId) ? mainId : list[0]?.id;
  const selected = list.length > 1 ? loaded.find((p: any) => p.id === wanted) : undefined;
  const options = list.map((p) => ({
    id: p.id, name_en: p.name_en, price: p.price, compare_price: p.compare_price,
    image: typeof p.images?.[0] === 'string' ? (p.images[0] as string) : (p.images?.[0] as any)?.image_url,
  }));
  return { options: list.length > 1 ? options : [], selected, pick: setPicked };
}
