import { Sidebar, SidebarContent, SidebarFooter, SidebarHeader, useSidebar } from '@/components/ui/sidebar';
import AdminNavTree, { AdminBrand, AdminProfileCard } from './AdminNavTree';

/**
 * Desktop admin sidebar: store logo, grouped menu (adminNav.ts), signed-in member.
 * Collapses to icons with the header's toggle; clicking a group icon widens it again.
 */
const AdminSidebar = () => {
  const { state, setOpen } = useSidebar();
  const collapsed = state === 'collapsed';

  return (
    <Sidebar collapsible="icon" className="border-r bg-background">
      <SidebarHeader className="flex h-16 justify-center border-b px-3">
        <AdminBrand collapsed={collapsed} />
      </SidebarHeader>
      <SidebarContent className="px-2 py-3">
        <AdminNavTree collapsed={collapsed} onExpandRequest={() => setOpen(true)} />
      </SidebarContent>
      <SidebarFooter className="border-t p-2">
        <AdminProfileCard collapsed={collapsed} />
      </SidebarFooter>
    </Sidebar>
  );
};

export default AdminSidebar;
