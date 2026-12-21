import { Link, useNavigate } from 'react-router-dom';
import { Package, Truck, CheckCircle2, Heart, ArrowRight, MapPin, Headphones, Pencil, Phone, ChevronRight } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { Loading, Panel, StatusBadge, OrderStepper, Thumb, Empty, usePortal, useRefreshPortal, when } from '@/components/account/shared';
import { portal, taka, type PortalOrder, type PortalProduct } from '@/lib/customerPortal';
import { useCart } from '@/contexts/CartContext';
import { toast } from 'sonner';

interface Overview {
  profile: { name: string; phone: string; email: string | null };
  stats: { total: number; in_progress: number; delivered: number; wishlist: number; spent: number };
  recent: PortalOrder[];
  recommended: PortalProduct[];
}

const STAT = [
  { key: 'total', label: 'Total Orders', icon: Package, tone: 'bg-orange-50 border-orange-100 text-orange-600' },
  { key: 'in_progress', label: 'In Progress', icon: Truck, tone: 'bg-blue-50 border-blue-100 text-blue-600' },
  { key: 'delivered', label: 'Delivered', icon: CheckCircle2, tone: 'bg-green-50 border-green-100 text-green-600' },
  { key: 'wishlist', label: 'Wishlist', icon: Heart, tone: 'bg-rose-50 border-rose-100 text-rose-500' },
] as const;

export default function Overview() {
  const { data, isLoading, error } = usePortal<Overview>('overview');
  const refresh = useRefreshPortal();
  const { addItem } = useCart();
  const nav = useNavigate();
  if (isLoading) return <Loading />;
  if (error || !data) return <Empty title="Could not load your account" text={(error as Error)?.message} />;
  const { profile, stats, recent, recommended } = data;
  const first = profile.name.split(' ')[0];
  const initials = profile.name.split(/\s+/).map((w) => w[0]).slice(0, 2).join('').toUpperCase();
  const active = recent.find((o) => ['pending', 'confirmed', 'shipped'].includes(o.status));

  const addToCart = (p: PortalProduct) => {
    addItem({ productId: p.id, productName: p.name, price: p.price, comparePrice: p.compare_price, quantity: 1, imageUrl: p.image_url ?? undefined });
    toast.success('Added to cart');
  };
  const save = async (p: PortalProduct) => { await portal('wishlist-toggle', { product_id: p.id }); refresh(); toast.success('Saved to wishlist'); };

  return (
    <div className="grid gap-6 xl:grid-cols-[minmax(0,1fr)_20rem]">
      <div className="min-w-0 space-y-6">
        <div>
          <h1 className="text-2xl font-bold tracking-tight sm:text-3xl">Hello, {first} 👋</h1>
          <p className="mt-1 text-sm text-muted-foreground">Welcome to your Zabely account. Manage your orders, profile and more from here.</p>
        </div>

        <div className="grid grid-cols-2 gap-3 md:grid-cols-4">
          {STAT.map(({ key, label, icon: Icon, tone }) => (
            <Link key={key} to={key === 'wishlist' ? '/account/wishlist' : '/account/orders'} className={`flex items-center gap-3 rounded-2xl border p-3 transition-shadow hover:shadow-md sm:p-4 ${tone}`}>
              <span className="flex h-11 w-11 shrink-0 items-center justify-center rounded-xl bg-white/80"><Icon className="h-6 w-6" /></span>
              <span><span className="block text-xs font-medium text-foreground/70">{label}</span><span className="block text-2xl font-extrabold leading-tight text-foreground">{stats[key]}</span></span>
            </Link>
          ))}
        </div>

        <section>
          <div className="mb-3 flex items-center justify-between">
            <h2 className="text-lg font-bold">Recent Orders</h2>
            <Link to="/account/orders" className="flex items-center gap-1 text-sm font-semibold text-primary">View All Orders <ArrowRight className="h-4 w-4" /></Link>
          </div>
          {recent.length === 0 ? <Empty title="No orders yet" text="When you place an order it will show up here, with live tracking." cta={{ to: '/shop', label: 'Start Shopping' }} /> : (
            <div className="space-y-3">
              {recent.map((o) => {
                const it = o.items[0];
                const highlight = active?.id === o.id;
                return (
                  <Panel key={o.id} className={highlight ? 'border-primary/40 bg-primary/[0.03]' : ''}>
                    <div className="flex gap-3 sm:gap-4">
                      <Thumb src={it?.image_url} alt={it?.product_name ?? 'Order'} className="h-20 w-20 sm:h-24 sm:w-24" />
                      <div className="min-w-0 flex-1">
                        <div className="flex flex-wrap items-start justify-between gap-2">
                          <div className="min-w-0">
                            <p className="font-bold">Order #{o.order_number}</p>
                            <p className="text-xs text-muted-foreground">Placed on {when(o.created_at)}</p>
                          </div>
                          <StatusBadge status={o.status} />
                        </div>
                        <p className="mt-1.5 truncate text-sm font-semibold">{it?.product_name}{o.items.length > 1 ? ` + ${o.items.length - 1} more` : ''}</p>
                        <p className="text-xs text-muted-foreground">Qty: {o.items.reduce((s, i) => s + i.quantity, 0)} <span className="mx-1">|</span> Total: <b className="text-foreground">{taka(o.total)}</b></p>
                        <Button asChild variant="outline" size="sm" className="mt-2 rounded-full border-primary/50 text-primary hover:bg-primary/5">
                          <Link to={`/account/orders/${o.id}`}>View Details <ArrowRight className="ml-1 h-3.5 w-3.5" /></Link>
                        </Button>
                      </div>
                    </div>
                    {highlight && <div className="mt-4 rounded-xl border bg-background/70 p-3"><OrderStepper order={o} /></div>}
                  </Panel>
                );
              })}
            </div>
          )}
        </section>

        {recommended.length > 0 && (
          <section>
            <div className="mb-3 flex items-center justify-between">
              <h2 className="text-lg font-bold">Recommended for You</h2>
              <Link to="/shop" className="flex items-center gap-1 text-sm font-semibold text-primary">View More <ArrowRight className="h-4 w-4" /></Link>
            </div>
            <div className="grid grid-cols-2 gap-3 lg:grid-cols-4">
              {recommended.map((p) => (
                <div key={p.id} className="group flex flex-col rounded-2xl border border-border/70 bg-card p-2.5 shadow-sm">
                  <div className="relative">
                    <Link to={`/product/${p.slug}`}><Thumb src={p.image_url} alt={p.name} className="aspect-[4/3] w-full" /></Link>
                    <button onClick={() => save(p)} aria-label="Save to wishlist" className="absolute right-1.5 top-1.5 flex h-8 w-8 items-center justify-center rounded-full bg-white/90 text-rose-500 shadow hover:scale-105"><Heart className="h-4 w-4" /></button>
                  </div>
                  <Link to={`/product/${p.slug}`} className="mt-2 line-clamp-2 text-sm font-semibold leading-snug">{p.name}</Link>
                  <p className="mt-1 font-bold text-primary">{taka(p.price)}{p.compare_price && p.compare_price > p.price ? <span className="ml-1.5 text-xs font-normal text-muted-foreground line-through">{taka(p.compare_price)}</span> : null}</p>
                  <Button size="sm" variant="outline" className="mt-2 rounded-full border-primary/50 text-primary hover:bg-primary/5" onClick={() => addToCart(p)}>Add to Cart</Button>
                </div>
              ))}
            </div>
          </section>
        )}
      </div>

      <aside className="space-y-4">
        <Panel className="bg-gradient-to-br from-card to-primary/[0.06]">
          <div className="flex items-center gap-4">
            <span className="flex h-16 w-16 shrink-0 items-center justify-center rounded-full bg-primary text-xl font-bold text-primary-foreground">{initials}</span>
            <div className="min-w-0">
              <p className="truncate text-lg font-bold">{profile.name}</p>
              <p className="flex items-center gap-1.5 text-sm text-muted-foreground"><Phone className="h-3.5 w-3.5" />{profile.phone.replace(/(\d{4})\d{4}(\d{2})$/, '$1****$2')}</p>
            </div>
          </div>
          <Button asChild variant="outline" className="mt-4 w-full rounded-full border-primary/50 text-primary hover:bg-primary/5"><Link to="/account/profile"><Pencil className="mr-2 h-4 w-4" />Edit Profile</Link></Button>
          {stats.spent > 0 && <p className="mt-3 text-center text-xs text-muted-foreground">Delivered so far: <b className="text-foreground">{taka(stats.spent)}</b></p>}
        </Panel>
        <Panel>
          <h2 className="mb-3 text-lg font-bold">Quick Actions</h2>
          <div className="space-y-2.5">
            {[
              { to: '/account/track', icon: Truck, title: 'Track an Order', sub: 'Check the latest delivery status', tone: 'bg-orange-50 text-orange-600' },
              { to: '/account/addresses', icon: MapPin, title: 'Manage Addresses', sub: 'Add, edit or remove addresses', tone: 'bg-blue-50 text-blue-600' },
              { to: '/account/support', icon: Headphones, title: 'Contact Support', sub: 'Get help with your order', tone: 'bg-violet-50 text-violet-600' },
            ].map(({ to, icon: Icon, title, sub, tone }) => (
              <button key={to} onClick={() => nav(to)} className={`flex w-full items-center gap-3 rounded-xl p-3 text-left transition-shadow hover:shadow-md ${tone.split(' ')[0]}`}>
                <span className={`flex h-11 w-11 shrink-0 items-center justify-center rounded-full bg-white ${tone.split(' ')[1]}`}><Icon className="h-5 w-5" /></span>
                <span className="min-w-0 flex-1"><span className="block text-sm font-semibold text-foreground">{title}</span><span className="block truncate text-xs text-muted-foreground">{sub}</span></span>
                <ChevronRight className="h-4 w-4 text-muted-foreground" />
              </button>
            ))}
          </div>
        </Panel>
      </aside>
    </div>
  );
}
