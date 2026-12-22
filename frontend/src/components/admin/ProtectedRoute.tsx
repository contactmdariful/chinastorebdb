import { useRef } from 'react';
import { Navigate, useLocation } from 'react-router-dom';
import { useAuth } from '@/contexts/AuthContext';
import { Skeleton } from '@/components/ui/skeleton';

interface ProtectedRouteProps {
  children: React.ReactNode;
  requireAdmin?: boolean;
  requiredPermission?: string;
}

/**
 * Lightweight stand-in for the admin shell shown while the session/roles
 * resolve. Renders the real frame geometry (sidebar + header + content grid)
 * so the panel appears instantly instead of a full-screen spinner.
 */
const AdminFrameSkeleton = () => (
  <div className="flex min-h-screen bg-background">
    <aside className="hidden w-64 shrink-0 border-r bg-card p-4 lg:block">
      <Skeleton className="mb-6 h-8 w-36" />
      <div className="space-y-2">
        {Array.from({ length: 10 }).map((_, i) => (
          <Skeleton key={i} className="h-9 w-full" />
        ))}
      </div>
    </aside>
    <div className="flex-1">
      <header className="flex h-16 items-center justify-between border-b px-4">
        <Skeleton className="h-6 w-40" />
        <Skeleton className="h-9 w-9 rounded-full" />
      </header>
      <main className="space-y-4 p-4 lg:p-6">
        <Skeleton className="h-8 w-56" />
        <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-4">
          {Array.from({ length: 4 }).map((_, i) => (
            <Skeleton key={i} className="h-28 w-full rounded-lg" />
          ))}
        </div>
        <Skeleton className="h-72 w-full rounded-lg" />
      </main>
    </div>
  </div>
);

const ProtectedRoute = ({ children, requireAdmin = false, requiredPermission }: ProtectedRouteProps) => {
  const { user, isAdmin, isStaff, isSuperAdmin, isLoading, hasPermission } = useAuth();
  const location = useLocation();

  // Once the page is shown, a later role re-check must not swap it for the skeleton:
  // that would unmount the page and lose anything typed into a form.
  const shown = useRef(false);
  if (isLoading && !shown.current) {
    return <AdminFrameSkeleton />;
  }


  if (!user) {
    return <Navigate to="/admin/login" state={{ from: location }} replace />;
  }

  if (requireAdmin && !isAdmin && !isSuperAdmin) {
    return <Navigate to="/admin/login" replace />;
  }

  if (!isStaff && !isAdmin && !isSuperAdmin) {
    return <Navigate to="/admin/login" replace />;
  }

  // Check specific permission
  if (requiredPermission && !hasPermission(requiredPermission)) {
    return (
      <div className="flex min-h-screen items-center justify-center flex-col gap-4">
        <div className="text-center">
          <h2 className="text-2xl font-bold text-destructive">Access Denied</h2>
          <p className="text-muted-foreground mt-2">You don't have permission to access this page.</p>
        </div>
      </div>
    );
  }

  shown.current = true;
  return <>{children}</>;
};

export default ProtectedRoute;
