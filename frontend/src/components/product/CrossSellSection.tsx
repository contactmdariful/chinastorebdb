import { useQuery } from '@tanstack/react-query';
import { Link } from 'react-router-dom';
import { Check, Plus } from 'lucide-react';
import { supabase } from '@/integrations/supabase/client';
import { useCart } from '@/contexts/CartContext';
import { getOptimizedImageUrl } from '@/lib/imageUtils';
import { publicCatalogCache } from '@/lib/publicCatalogCache';
import { normalizeTiers } from '@/lib/quantityTiers';
import { bnTaka } from '@/lib/bnNumber';

export interface CrossSellProduct {
  id: string;
  name_en: string;
  slug: string;
  price: number;
  compare_price: number | null;
  quantity_tiers?: unknown;
  image: string | null;
}

/** Products the admin suggested with this one (Admin → Products → "এর সাথে নিতে পারেন"), active ones only. */
export function useCrossSellProducts(ids: string[] | null | undefined) {
  const key = (ids || []).slice(0, 6);
  return useQuery({
    queryKey: ['cross-sell', key.join(',')],
    enabled: key.length > 0,
    ...publicCatalogCache,
    queryFn: async (): Promise<CrossSellProduct[]> => {
      const { data, error } = await supabase.from('products')
        .select('id,name_en,slug,price,compare_price,quantity_tiers,product_images(image_url,sort_order)')
        .in('id', key).eq('is_active', true);
      if (error) throw error;
      type Row = { id: string; name_en: string; slug: string; price: number; compare_price: number | null; quantity_tiers: unknown; product_images: { image_url: string; sort_order: number | null }[] | null };
      const rows = (data || []) as unknown as Row[];
      return key.map((id) => rows.find((r) => r.id === id)).filter((r): r is Row => !!r).map((r) => ({
        id: r.id, name_en: r.name_en, slug: r.slug, price: Number(r.price), compare_price: r.compare_price === null ? null : Number(r.compare_price),
        quantity_tiers: r.quantity_tiers,
        image: [...(r.product_images || [])].sort((a, b) => (a.sort_order ?? 0) - (b.sort_order ?? 0))[0]?.image_url ?? null,
      }));
    },
  });
}

/** "এর সাথে নিতে পারেন": one tap adds the product to the same order. Hidden when nothing is suggested. */
export default function CrossSellSection({ ids }: { ids?: string[] | null }) {
  const { data = [] } = useCrossSellProducts(ids);
  const { items, addItem } = useCart();
  if (!data.length) return null;
  return (
    <section className="font-bangla" aria-labelledby="cross-sell-title">
      <h2 id="cross-sell-title" className="mb-1 text-lg font-bold md:text-2xl">এর সাথে নিতে পারেন</h2>
      <p className="mb-3 text-sm text-muted-foreground">একই ডেলিভারিতে আসবে।</p>
      <ul className="grid gap-2.5 sm:grid-cols-2">
        {data.map((p) => {
          const inCart = items.some((i) => i.productId === p.id);
          return (
            <li key={p.id} className="flex items-center gap-3 rounded-lg border border-border p-2.5">
              <Link to={`/product/${p.slug}`} className="shrink-0">
                {p.image
                  ? <img src={getOptimizedImageUrl(p.image, 160)} alt={p.name_en} width={64} height={64} loading="lazy" decoding="async" className="h-16 w-16 rounded-md border object-cover" />
                  : <div className="h-16 w-16 rounded-md bg-muted" />}
              </Link>
              <div className="min-w-0 flex-1">
                <Link to={`/product/${p.slug}`} className="line-clamp-2 text-sm font-semibold leading-snug text-foreground">{p.name_en.split(/\s+\|\s+/)[0]}</Link>
                <p className="mt-0.5 text-sm">
                  <span className="font-bold text-primary">{bnTaka(p.price)}</span>
                  {p.compare_price && p.compare_price > p.price && <span className="ml-1.5 text-xs text-muted-foreground line-through">{bnTaka(p.compare_price)}</span>}
                </p>
              </div>
              <button type="button" disabled={inCart} data-cross-sell={p.id}
                onClick={() => addItem({ productId: p.id, productName: p.name_en, price: p.price, comparePrice: p.compare_price, quantity: 1, imageUrl: p.image ?? undefined, tiers: normalizeTiers(p.quantity_tiers) })}
                className="inline-flex min-h-11 shrink-0 items-center gap-1 rounded-lg border border-primary px-3 text-sm font-semibold text-primary disabled:border-emerald-600 disabled:text-emerald-700 touch-manipulation">
                {inCart ? <><Check className="h-4 w-4" />যোগ হয়েছে</> : <><Plus className="h-4 w-4" />যোগ করুন</>}
              </button>
            </li>
          );
        })}
      </ul>
    </section>
  );
}
