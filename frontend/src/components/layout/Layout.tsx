import { ReactNode, Suspense } from 'react';
import { Link } from 'react-router-dom';
import Footer from './Footer';
import IdleMount from '@/components/common/IdleMount';
import { useSiteInfo } from '@/hooks/useSettings';
import { getOptimizedImageUrl } from '@/lib/imageUtils';
import { lazyWithRetry } from '@/lib/lazyWithRetry';

// Non-critical UI — lazy chunk + idle-mounted so they don't block first paint.
const WhatsAppFloatingButton = lazyWithRetry(() => import('@/components/common/WhatsAppFloatingButton'));
const ScrollToTopButton = lazyWithRetry(() => import('@/components/common/ScrollToTopButton'));

/** Header and footer of the plain pages (policies, order tracking, order success). No shop, search or cart. */
const Layout = ({ children }: { children: ReactNode; hideMobileNav?: boolean; reserveBottomBar?: boolean }) => {
  const { data: siteInfo } = useSiteInfo();
  const name = siteInfo?.name_en || 'ChinaStoreBD';
  const logo = (siteInfo as any)?.header_logo_url || (siteInfo as any)?.logo_url;
  return (
    <div className="flex min-h-screen flex-col bg-background">
      <header className="border-b bg-card">
        <div className="container mx-auto flex h-14 items-center justify-between gap-4 px-4">
          <Link to="/" className="text-xl font-extrabold tracking-tight">
            {logo ? <img src={getOptimizedImageUrl(logo, 240, 80)} alt={name} className="h-8 w-auto object-contain" /> : name}
          </Link>
          <Link to="/track-order" className="text-sm font-semibold text-primary">অর্ডার ট্র্যাক করুন</Link>
        </div>
      </header>
      <main className="flex-1">{children}</main>
      <Footer />
      <IdleMount>
        <Suspense fallback={null}>
          <WhatsAppFloatingButton />
          <ScrollToTopButton />
        </Suspense>
      </IdleMount>
    </div>
  );
};

export default Layout;
