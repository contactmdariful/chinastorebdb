import { cn } from '@/lib/utils';
import { CSSProperties, ReactNode, useState } from 'react';
import { SidebarProvider, SidebarTrigger } from '@/components/ui/sidebar';
import { Sheet, SheetContent, SheetTitle, SheetTrigger } from '@/components/ui/sheet';
import { Button } from '@/components/ui/button';
import { Menu, Search, X } from 'lucide-react';
import AdminSidebar from './AdminSidebar';
import MobileAdminSidebar from './MobileAdminSidebar';
import AdminBreadcrumb from './AdminBreadcrumb';
import { AdminBrand } from './AdminNavTree';
import { AdminNotifications, AdminSearch, AdminUserMenu } from './AdminTopBar';
import { useIsMobile } from '@/hooks/use-mobile';

interface AdminLayoutProps {
  children: ReactNode;
  /**
   * Let <main> itself scroll under the admin header (fixed viewport height), so
   * sticky bars inside the page (e.g. the product editor's Save bar) stay visible.
   */
  scrollMain?: boolean;
  /** Kept for existing callers; every admin page now fills the screen width. */
  containWideContent?: boolean;
  /** Pages whose own header already says where you are (and the sidebar shows it). */
  hideBreadcrumb?: boolean;
}

const sidebarSize = { '--sidebar-width': '16.5rem', '--sidebar-width-icon': '4rem' } as CSSProperties;

const AdminLayout = ({ children, scrollMain = false, hideBreadcrumb = false }: AdminLayoutProps) => {
  const isMobile = useIsMobile();
  const [mobileOpen, setMobileOpen] = useState(false);
  const [searchOpen, setSearchOpen] = useState(false);

  if (isMobile) {
    return (
      <div className="flex min-h-screen w-full flex-col bg-muted/40">
        <header className="sticky top-0 z-50 border-b bg-background shadow-sm">
          <div className="flex h-14 items-center gap-1.5 px-2">
            <Sheet open={mobileOpen} onOpenChange={setMobileOpen}>
              <SheetTrigger asChild>
                <Button variant="ghost" size="icon" className="shrink-0" aria-label="Open menu">
                  <Menu className="h-5 w-5" />
                </Button>
              </SheetTrigger>
              <SheetContent side="left" className="w-[290px] max-w-[85vw] p-0">
                <SheetTitle className="sr-only">Admin menu</SheetTitle>
                <MobileAdminSidebar onNavigate={() => setMobileOpen(false)} />
              </SheetContent>
            </Sheet>
            <div className="min-w-0 flex-1"><AdminBrand /></div>
            <Button variant="ghost" size="icon" className="shrink-0" aria-label={searchOpen ? 'Close search' : 'Search orders'}
              onClick={() => setSearchOpen((v) => !v)}>
              {searchOpen ? <X className="h-5 w-5" /> : <Search className="h-5 w-5" />}
            </Button>
            <AdminNotifications />
            <AdminUserMenu compact />
          </div>
          {searchOpen && (
            <div className="border-t px-3 py-2">
              <AdminSearch autoFocus onDone={() => setSearchOpen(false)} />
            </div>
          )}
        </header>

        <main className={cn('flex-1 p-3 sm:p-4 overflow-auto', scrollMain && 'h-[calc(100dvh-3.5rem)] flex-none overscroll-contain')}>
          {!hideBreadcrumb && <AdminBreadcrumb />}
          {children}
        </main>
      </div>
    );
  }

  return (
    <SidebarProvider style={sidebarSize}>
      <div className="flex min-h-screen w-full">
        <AdminSidebar />
        <div className="flex-1 flex flex-col bg-muted/40 min-w-0">
          <header className="h-16 border-b bg-background flex items-center px-4 lg:px-6 gap-3 sticky top-0 z-40 shadow-sm">
            <SidebarTrigger className="shrink-0" aria-label="Collapse or expand menu" />
            <AdminSearch className="w-full max-w-md" />
            <div className="ml-auto flex items-center gap-1.5">
              <AdminNotifications />
              <div className="mx-1 h-8 w-px bg-border" aria-hidden />
              <AdminUserMenu />
            </div>
          </header>

          {/* Full width on every admin page: no centred box leaving empty side gaps on wide screens. */}
          <main className={cn('flex-1 min-w-0 p-3 sm:p-4 lg:p-6 overflow-auto', scrollMain && 'h-[calc(100dvh-4rem)] flex-none overscroll-contain')}>
            <div className="w-full min-w-0">
              {!hideBreadcrumb && <AdminBreadcrumb />}
              {children}
            </div>
          </main>
        </div>
      </div>
    </SidebarProvider>
  );
};

export default AdminLayout;
