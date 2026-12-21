import { Navigate, NavLink, Outlet, useLocation } from 'react-router-dom';
import { LayoutDashboard, Package, MapPin as TrackIcon, Heart, Map, CreditCard, RotateCcw, Star, User, LifeBuoy, LogOut } from 'lucide-react';
import Layout from '@/components/layout/Layout';
import SEOHead from '@/components/common/SEOHead';
import { useAuth } from '@/contexts/AuthContext';
import { cn } from '@/lib/utils';
import { Loading } from '@/components/account/shared';

const MAIN = [
  { to: '/account', label: 'Overview', icon: LayoutDashboard, end: true },
  { to: '/account/orders', label: 'My Orders', icon: Package },
  { to: '/account/track', label: 'Track Order', icon: TrackIcon },
  { to: '/account/wishlist', label: 'Wishlist', icon: Heart },
  { to: '/account/addresses', label: 'Addresses', icon: Map },
  { to: '/account/payments', label: 'Payments', icon: CreditCard },
  { to: '/account/returns', label: 'Returns & Refunds', icon: RotateCcw },
  { to: '/account/reviews', label: 'Reviews', icon: Star },
];
const MORE: { to: string; label: string; icon: typeof User; end?: boolean }[] = [
  { to: '/account/profile', label: 'My Profile', icon: User },
  { to: '/account/support', label: 'Help & Support', icon: LifeBuoy },
];

const linkClass = ({ isActive }: { isActive: boolean }) => cn(
  'flex items-center gap-3 rounded-xl px-3 py-2.5 text-sm font-medium transition-colors',
  isActive ? 'bg-primary/10 text-primary shadow-[inset_3px_0_0_hsl(var(--primary))]' : 'text-foreground/75 hover:bg-muted hover:text-foreground');

/** Signed-in customers only. Sidebar on desktop, a scrolling tab strip on phones. */
export default function AccountLayout() {
  const { user, isCustomer, isLoading, signOut } = useAuth();
  const loc = useLocation();
  if (isLoading) return <Layout><Loading /></Layout>;
  if (!user || !isCustomer) return <Navigate to="/customer/login" state={{ from: loc.pathname }} replace />;

  const all = [...MAIN, ...MORE];
  return (
    <Layout>
      <SEOHead title="My Account - ChinaStoreBD" canonicalPath="/account" noindex />
      <div className="container mx-auto px-3 py-4 sm:px-6 lg:px-8 lg:py-8">
        {/* phones and tablets: a strip of tabs */}
        <nav aria-label="Account" className="-mx-3 mb-4 flex gap-2 overflow-x-auto px-3 pb-1 [scrollbar-width:none] lg:hidden [&::-webkit-scrollbar]:hidden">
          {all.map(({ to, label, icon: Icon, end }) => (
            <NavLink key={to} to={to} end={end} className={({ isActive }) => cn('flex shrink-0 items-center gap-1.5 rounded-full border px-3.5 py-2 text-sm font-medium',
              isActive ? 'border-primary bg-primary text-primary-foreground' : 'border-border bg-card text-foreground/80')}>
              <Icon className="h-4 w-4" />{label}
            </NavLink>
          ))}
        </nav>
        <div className="grid gap-6 lg:grid-cols-[15.5rem_minmax(0,1fr)] xl:gap-8">
          <aside className="hidden lg:block">
            <div className="sticky top-24 rounded-2xl border border-border/70 bg-card p-3 shadow-sm">
              <nav aria-label="Account" className="space-y-1">
                {MAIN.map(({ to, label, icon: Icon, end }) => <NavLink key={to} to={to} end={end} className={linkClass}><Icon className="h-[18px] w-[18px]" />{label}</NavLink>)}
              </nav>
              <div className="my-3 border-t border-border" />
              <nav className="space-y-1">
                {MORE.map(({ to, label, icon: Icon }) => <NavLink key={to} to={to} className={linkClass}><Icon className="h-[18px] w-[18px]" />{label}</NavLink>)}
              </nav>
              <div className="my-3 border-t border-border" />
              <button onClick={() => signOut()} className="flex w-full items-center gap-3 rounded-xl px-3 py-2.5 text-sm font-medium text-destructive transition-colors hover:bg-destructive/10">
                <LogOut className="h-[18px] w-[18px]" />Sign Out
              </button>
            </div>
          </aside>
          <main className="min-w-0"><Outlet /></main>
        </div>
      </div>
    </Layout>
  );
}
