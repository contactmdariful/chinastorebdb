import AdminNavTree, { AdminBrand, AdminProfileCard } from './AdminNavTree';

interface MobileAdminSidebarProps {
  onNavigate: () => void;
}

/** Phone/tablet drawer: the same menu as the desktop sidebar. */
const MobileAdminSidebar = ({ onNavigate }: MobileAdminSidebarProps) => (
  <div className="flex h-full flex-col bg-background">
    <div className="flex h-14 shrink-0 items-center border-b px-4">
      <AdminBrand />
    </div>
    <div className="flex-1 overflow-y-auto overscroll-contain px-2 py-3">
      <AdminNavTree onNavigate={onNavigate} />
    </div>
    <div className="shrink-0 border-t p-2 pb-[max(0.5rem,env(safe-area-inset-bottom))]">
      <AdminProfileCard onSignOut={onNavigate} onNavigateProfile={onNavigate} />
    </div>
  </div>
);

export default MobileAdminSidebar;
