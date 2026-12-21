import { useState } from 'react';
import { useQuery } from '@tanstack/react-query';
import { Loader2, Plus } from 'lucide-react';
import { supabase } from '@/integrations/supabase/client';
import { useCrossSellProducts } from '@/components/product/CrossSellSection';
import { getOptimizedImageUrl } from '@/lib/imageUtils';
import { bnTaka } from '@/lib/bnNumber';
import { unitPrice } from '@/lib/quantityTiers';

export interface AddedToOrder { productName: string; unitPrice: number; subtotal: number; total: number }

interface Props {
  orderId: string;
  productIds: string[];
  onAdded: (r: AddedToOrder) => void;
}

/**
 * Right after ordering: products suggested for what was ordered, each with "অর্ডারে যোগ করুন". Goes into
 * the same order and the same delivery, with no extra delivery charge (server: public_add_to_recent_order,
 * 30 minutes, only before the order is processed).
 */
export default function AfterOrderOffer({ orderId, productIds, onAdded }: Props) {
  const [added, setAdded] = useState<string[]>([]);
  const [busy, setBusy] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [shownAt] = useState(() => Date.now());

  const { data: suggested = [] } = useQuery({
    queryKey: ['after-order-suggestions', productIds.join(',')],
    enabled: productIds.length > 0,
    staleTime: 5 * 60_000,
    queryFn: async () => {
      const { data } = await supabase.from('products').select('id,cross_sell_ids').in('id', productIds);
      const ids = new Set<string>();
      for (const r of (data || []) as { id: string; cross_sell_ids: unknown }[]) {
        if (Array.isArray(r.cross_sell_ids)) for (const id of r.cross_sell_ids) if (typeof id === 'string' && !productIds.includes(id)) ids.add(id);
      }
      return [...ids].slice(0, 3);
    },
  });
  const { data: products = [] } = useCrossSellProducts(suggested);
  if (!products.length || Date.now() - shownAt > 25 * 60_000) return null;

  const add = async (id: string) => {
    setBusy(id); setError(null);
    const { data, error: e } = await supabase.rpc('public_add_to_recent_order' as never, { _order_id: orderId, _product_id: id, _quantity: 1 } as never);
    setBusy(null);
    const r = data as { subtotal?: number; total?: number; product_name?: string; unit_price?: number } | null;
    if (e || !r || typeof r.total !== 'number') {
      setError('এই অর্ডারে আর যোগ করা যাচ্ছে না। দরকার হলে আমাদের কল করুন।');
      return;
    }
    setAdded((a) => [...a, id]);
    onAdded({ productName: r.product_name || '', unitPrice: r.unit_price ?? 0, subtotal: r.subtotal ?? 0, total: r.total });
  };

  return (
    <section className="rounded-xl border border-primary/30 bg-primary/5 p-4 font-bangla" aria-labelledby="after-order-title">
      <h3 id="after-order-title" className="text-base font-bold text-foreground">একই ডেলিভারিতে এটাও নিতে পারেন</h3>
      <p className="mb-3 text-sm text-muted-foreground">বাড়তি ডেলিভারি চার্জ লাগবে না। এক চাপেই আপনার এই অর্ডারে যোগ হবে।</p>
      <ul className="space-y-2.5">
        {products.map((p) => {
          const done = added.includes(p.id);
          return (
            <li key={p.id} className="flex items-center gap-3 rounded-lg border border-border bg-background p-2.5">
              {p.image
                ? <img src={getOptimizedImageUrl(p.image, 160)} alt="" width={56} height={56} loading="lazy" className="h-14 w-14 shrink-0 rounded-md border object-cover" />
                : <div className="h-14 w-14 shrink-0 rounded-md bg-muted" />}
              <div className="min-w-0 flex-1">
                <p className="line-clamp-2 text-sm font-semibold leading-snug">{p.name_en.split(/\s+\|\s+/)[0]}</p>
                <p className="text-sm font-bold text-primary">{bnTaka(unitPrice(p.price, p.quantity_tiers, 1))}</p>
              </div>
              <button type="button" disabled={done || busy !== null} onClick={() => void add(p.id)} data-after-order={p.id}
                className="inline-flex min-h-11 shrink-0 items-center gap-1 rounded-lg bg-primary px-3 text-sm font-bold text-primary-foreground disabled:bg-emerald-600 disabled:opacity-100">
                {busy === p.id ? <Loader2 className="h-4 w-4 animate-spin" /> : done ? 'যোগ হয়েছে' : <><Plus className="h-4 w-4" />অর্ডারে যোগ করুন</>}
              </button>
            </li>
          );
        })}
      </ul>
      {error && <p className="mt-2 text-sm font-semibold text-destructive">{error}</p>}
    </section>
  );
}
