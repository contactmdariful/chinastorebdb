import { Link, useLocation } from 'react-router-dom';
import { Home, ShoppingBag, ShoppingCart, MapPin, User } from 'lucide-react';
import { useCart } from '@/contexts/CartContext';
import { useAuth } from '@/contexts/AuthContext';
import { cn } from '@/lib/utils';

/**
 * Phone/tablet menu (owner, Dec 2026): a floating rounded dock a little above the screen edge.
 * The open page is a soft orange pill; Cart sits in the middle as a raised orange button with its count.
 * Height (incl. the 0.5 rem gap) is 4.5 rem + the safe area — the product order bar, the cart bar and the
 * floating buttons sit above it
 * (the raised Cart button reaches ~5.75 rem, so bars start at 6.25 rem).
 */
const MobileBottomNav = () => {
  const location = useLocation();
  const { getItemCount } = useCart();
  const { user, isAdmin, isStaff } = useAuth();

  const cartCount = getItemCount();
  const isCustomerLoggedIn = !!user && !isAdmin && !isStaff;

  const isActive = (href: string) => {
    if (href === '/') return location.pathname === '/';
    return location.pathname.startsWith(href);
  };

  const accountUrl = isCustomerLoggedIn ? '/account' : '/customer/login';
  const accountLabel = isCustomerLoggedIn ? 'Account' : 'Login';

  const side = [
    { icon: Home, label: 'Home', url: '/' },
    { icon: ShoppingBag, label: 'Shop', url: '/shop' },
  ];
  const sideRight = [
    { icon: MapPin, label: 'Track', url: '/track-order' },
    { icon: User, label: accountLabel, url: accountUrl },
  ];
  const cartActive = isActive('/cart');

  const tab = (item: { icon: typeof Home; label: string; url: string }) => {
    const active = isActive(item.url);
    return (
      <Link
        key={item.url}
        to={item.url}
        aria-current={active ? 'page' : undefined}
        className="flex min-w-0 flex-1 items-center justify-center touch-manipulation"
      >
        <span
          className={cn(
            'flex min-h-12 w-full max-w-[4.75rem] flex-col items-center justify-center gap-1 rounded-xl px-1 transition-colors duration-200',
            active ? 'bg-primary/10 text-primary' : 'text-muted-foreground active:bg-muted',
          )}
        >
          <item.icon className={cn('h-[22px] w-[22px]', active ? 'stroke-[2.4]' : 'stroke-[1.9]')} aria-hidden />
          <span className={cn('text-[11px] leading-none', active ? 'font-bold' : 'font-semibold')}>{item.label}</span>
        </span>
      </Link>
    );
  };

  return (
    <nav
      aria-label="Main menu"
      data-mobile-nav
      className="fixed inset-x-3 z-50 lg:hidden"
      style={{ bottom: 'calc(0.5rem + env(safe-area-inset-bottom, 0px))' }}
    >
      <div className="flex h-16 items-center gap-1 rounded-2xl border border-border/70 bg-background px-1.5 shadow-[0_8px_28px_rgba(15,23,42,0.14)] backdrop-blur-md">
        {side.map(tab)}

        <Link
          to="/cart"
          aria-label={cartCount > 0 ? `Cart, ${cartCount} items` : 'Cart'}
          aria-current={cartActive ? 'page' : undefined}
          className="flex flex-1 flex-col items-center justify-center touch-manipulation"
        >
          <span
            className={cn(
              'relative -mt-5 flex h-14 w-14 items-center justify-center rounded-full bg-primary text-primary-foreground shadow-lg shadow-primary/35 ring-4 ring-background transition-transform active:scale-95',
              cartActive && 'ring-primary/20',
            )}
          >
            <ShoppingCart className="h-6 w-6 stroke-[2.2]" aria-hidden />
            {cartCount > 0 && (
              <span className="absolute -right-1 -top-1 flex h-5 min-w-5 items-center justify-center rounded-full bg-foreground px-1 text-[10px] font-bold text-background ring-2 ring-background">
                {cartCount > 99 ? '99+' : cartCount}
              </span>
            )}
          </span>
          <span className={cn('mt-1 text-[11px] leading-none', cartActive ? 'font-bold text-primary' : 'font-semibold text-muted-foreground')}>Cart</span>
        </Link>

        {sideRight.map(tab)}
      </div>
    </nav>
  );
};

export default MobileBottomNav;
