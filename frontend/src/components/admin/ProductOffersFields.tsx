import { useMemo, useState } from 'react';
import { useQuery } from '@tanstack/react-query';
import { Plus, X } from 'lucide-react';
import { supabase } from '@/integrations/supabase/client';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { Checkbox } from '@/components/ui/checkbox';

type TierRow = { qty: string; price: string };
/** Changes are passed as functions of the latest value, so quick edits in a row never undo each other. */
type Update<T> = (update: (current: T) => T) => void;

/** "Buy more, pay less": rows of (from quantity, price for each item). */
export function QuantityTiersEditor({ tiers, basePrice, onChange }: { tiers: TierRow[]; basePrice: number; onChange: Update<TierRow[]> }) {
  const set = (i: number, patch: Partial<TierRow>) => onChange((cur) => cur.map((t, j) => (j === i ? { ...t, ...patch } : t)));
  return (
    <div className="space-y-2" data-quantity-tiers-editor>
      <Label>Quantity offer (buy more, pay less per item)</Label>
      {tiers.map((t, i) => {
        const qty = Number(t.qty), price = Number(t.price);
        const bad = t.qty !== '' && t.price !== '' && (!(qty >= 2) || !(price > 0) || (basePrice > 0 && price >= basePrice));
        return (
          <div key={i} className="flex flex-wrap items-center gap-2">
            <span className="text-sm text-muted-foreground">From</span>
            <Input aria-label="From quantity" type="number" min={2} max={100} className="w-20" value={t.qty} onChange={(e) => set(i, { qty: e.target.value })} />
            <span className="text-sm text-muted-foreground">items, each ৳</span>
            <Input aria-label="Price for each item" type="number" min={1} className="w-28" value={t.price} onChange={(e) => set(i, { price: e.target.value })} />
            <Button type="button" variant="ghost" size="icon" aria-label="Remove offer" onClick={() => onChange((cur) => cur.filter((_, j) => j !== i))}><X className="h-4 w-4" /></Button>
            {bad && <span className="text-xs text-destructive">Quantity 2 or more, price below the normal price</span>}
          </div>
        );
      })}
      <Button type="button" variant="outline" size="sm" onClick={() => onChange((cur) => [...cur, { qty: String((Number(cur.at(-1)?.qty) || 1) + 1), price: '' }])}>
        <Plus className="mr-1 h-4 w-4" />Add offer
      </Button>
      <p className="font-bangla text-xs text-muted-foreground">যেমন: ২টি থেকে প্রতিটি ৳২,৭৯৯। পেজে "বেশি নিলে বেশি সাশ্রয়" হিসেবে দেখাবে; অর্ডারের দাম সার্ভারও একই নিয়মে হিসাব করে।</p>
    </div>
  );
}

/** Products suggested with this one (product page, cart and right after ordering). Up to 6. */
export function CrossSellPicker({ selected, excludeId, onChange }: { selected: string[]; excludeId?: string; onChange: Update<string[]> }) {
  const [q, setQ] = useState('');
  const { data: products = [] } = useQuery({
    queryKey: ['admin-cross-sell-options'],
    staleTime: 60_000,
    queryFn: async () => {
      const { data, error } = await supabase.from('products').select('id,name_en,price,is_active').order('name_en');
      if (error) throw error;
      return (data || []) as { id: string; name_en: string; price: number; is_active: boolean }[];
    },
  });
  const shown = useMemo(() => {
    const needle = q.trim().toLowerCase();
    return products.filter((p) => p.id !== excludeId && (selected.includes(p.id) || (p.is_active && (!needle || p.name_en.toLowerCase().includes(needle)))))
      .sort((a, b) => Number(selected.includes(b.id)) - Number(selected.includes(a.id))).slice(0, 40);
  }, [products, q, selected, excludeId]);
  const toggle = (id: string, on: boolean) => onChange((cur) => (on ? (cur.includes(id) ? cur : [...cur, id].slice(0, 6)) : cur.filter((x) => x !== id)));
  const byId = useMemo(() => new Map(products.map((p) => [p.id, p])), [products]);
  // Picked products show as chips; the list opens only while searching, so the form stays short.
  const results = q.trim() ? shown.filter((p) => !selected.includes(p.id)).slice(0, 8) : [];
  return (
    <div className="space-y-2" data-cross-sell-picker>
      <Label className="text-base font-semibold">সাথে কিনুন ({selected.length}/6)</Label>
      {selected.length > 0 && (
        <div className="flex flex-wrap gap-1.5">
          {selected.map((id) => (
            <span key={id} className="inline-flex max-w-full items-center gap-1 rounded-md bg-muted px-2 py-1 text-xs">
              <span className="truncate">{byId.get(id)?.name_en ?? '…'}</span>
              <button type="button" className="shrink-0 rounded p-0.5 hover:bg-background" aria-label={`Remove ${byId.get(id)?.name_en ?? 'product'}`} onClick={() => toggle(id, false)}>
                <X className="h-3 w-3" />
              </button>
            </span>
          ))}
        </div>
      )}
      <Input placeholder="প্রোডাক্ট খুঁজুন" value={q} onChange={(e) => setQ(e.target.value)} aria-label="Search products to suggest" disabled={selected.length >= 6} />
      {q.trim() && (
        <div className="max-h-56 space-y-1 overflow-y-auto rounded-md border p-1">
          {results.map((p) => (
            <button key={p.id} type="button" onClick={() => { toggle(p.id, true); setQ(''); }}
              className="flex w-full items-center gap-2 rounded px-2 py-1.5 text-left text-sm hover:bg-muted">
              <span className="min-w-0 flex-1 truncate">{p.name_en}</span>
              <span className="text-muted-foreground">৳{p.price}</span>
            </button>
          ))}
          {!results.length && <p className="p-2 text-sm text-muted-foreground">কিছু পাওয়া যায়নি</p>}
        </div>
      )}
      <p className="font-bangla text-xs text-muted-foreground">প্রোডাক্ট পেজে "এর সাথে নিতে পারেন" আর অর্ডারের পরে "একই ডেলিভারিতে এটাও নিতে পারেন" হিসেবে দেখাবে।</p>
    </div>
  );
}
