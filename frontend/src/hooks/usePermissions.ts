import { useAuth } from '@/contexts/AuthContext';

export const usePermissions = () => {
  const { permissions, hasPermission, userRoles, isSuperAdmin } = useAuth();
  
  return {
    permissions,
    hasPermission,
    userRoles,
    isSuperAdmin,
  };
};
