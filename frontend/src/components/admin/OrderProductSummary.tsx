import { Package } from 'lucide-react';
import { adminThumbUrl } from '@/lib/adminThumb';
import { Button } from '@/components/ui/button';
import { Popover, PopoverContent, PopoverTrigger } from '@/components/ui/popover';
import type { OrderProductPreview } from '@/lib/adminOrderProducts';

function ProductLine({ item }: { item: OrderProductPreview }) {
  return <div className="flex items-start gap-2 min-w-0">
    {item.image_url ? <img src={adminThumbUrl(item.image_url, 40)} alt="" loading="lazy" decoding="async" className="h-10 w-10 shrink-0 rounded object-cover" onError={e => { e.currentTarget.style.visibility = 'hidden'; }} />
      : <div className="h-10 w-10 shrink-0 rounded bg-muted flex items-center justify-center"><Package className="h-4 w-4 text-muted-foreground" /></div>}
    <div className="min-w-0 text-sm"><p className="font-medium line-clamp-2 break-words">{item.product_name}</p>
      <p className="text-xs text-muted-foreground break-words">{[item.size, item.color].filter(Boolean).join(' · ')}{(item.size || item.color) && ' · '}Qty {item.quantity}</p>
    </div>
  </div>;
}

export default function OrderProductSummary({ items, loading, error }: { items: OrderProductPreview[]; loading?: boolean; error?: boolean }) {
  if (loading && !items.length) return <span className="text-xs text-muted-foreground">Loading products…</span>;
  if (!items.length) return <span className="text-xs text-muted-foreground">{error ? 'Products unavailable' : 'No saved product details'}</span>;
  return <div className="min-w-[150px] max-w-[240px] space-y-1">
    <ProductLine item={items[0]} />
    {items.length > 1 && <Popover><PopoverTrigger asChild><Button variant="link" size="sm" className="h-7 px-0 text-xs" aria-label={`View all ${items.length} products`}>+{items.length - 1} more</Button></PopoverTrigger>
      <PopoverContent className="w-80 max-w-[calc(100vw-2rem)] max-h-80 overflow-y-auto space-y-3" align="start">
        <p className="text-sm font-semibold">Order products ({items.length})</p>
        {items.map(item => <ProductLine key={item.id} item={item} />)}
      </PopoverContent></Popover>}
  </div>;
}