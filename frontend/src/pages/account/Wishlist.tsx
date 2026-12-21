import { Link } from 'react-router-dom';
import { Heart, Trash2 } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { toast } from 'sonner';
import { Empty, Loading, PageTitle, Thumb, usePortal, useRefreshPortal } from '@/components/account/shared';
import { portal, taka, type PortalProduct } from '@/lib/customerPortal';
import { useCart } from '@/contexts/CartContext';

export default function Wishlist() {
  const { data, isLoading } = usePortal<{ items: PortalProduct[] }>('wishlist');
  const refresh = useRefreshPortal();
  const { addItem } = useCart();
  if (isLoading) return <Loading />;
  const items = data?.items ?? [];
  const remove = async (p: PortalProduct) => { await portal('wishlist-toggle', { product_id: p.id }); refresh(); };
  return (
    <div>
      <PageTitle title="Wishlist" hint={`${items.length} saved product${items.length === 1 ? '' : 's'}`} />
      {items.length === 0 ? <Empty icon={<Heart className="h-6 w-6" />} title="Your wishlist is empty" text="Save products from Recommended for You and find them here later." cta={{ to: '/shop', label: 'Browse Products' }} /> : (
        <div className="grid grid-cols-2 gap-3 md:grid-cols-3 xl:grid-cols-4">
          {items.map((p) => (
            <div key={p.id} className="flex flex-col rounded-2xl border bg-card p-2.5 shadow-sm">
              <Link to={`/product/${p.slug}`}><Thumb src={p.image_url} alt={p.name} className="aspect-square w-full" /></Link>
              <Link to={`/product/${p.slug}`} className="mt-2 line-clamp-2 text-sm font-semibold">{p.name}</Link>
              <p className="mt-1 font-bold text-primary">{taka(p.price)}</p>
              <div className="mt-2 flex gap-2">
                <Button size="sm" className="flex-1 rounded-full" disabled={p.in_stock === false}
                  onClick={() => { addItem({ productId: p.id, productName: p.name, price: p.price, comparePrice: p.compare_price, quantity: 1, imageUrl: p.image_url ?? undefined }); toast.success('Added to cart'); }}>
                  {p.in_stock === false ? 'Out of stock' : 'Add to Cart'}</Button>
                <Button size="icon" variant="outline" className="rounded-full" aria-label="Remove" onClick={() => remove(p)}><Trash2 className="h-4 w-4" /></Button>
              </div>
            </div>
          ))}
        </div>
      )}
    </div>
  );
}
