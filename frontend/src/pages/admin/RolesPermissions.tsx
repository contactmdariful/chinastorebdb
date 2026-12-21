import AdminLayout from '@/components/admin/AdminLayout';
import AdminPageHeader from '@/components/admin/AdminPageHeader';
import PermissionMatrix from '@/components/admin/PermissionMatrix';
import { Card, CardContent } from '@/components/ui/card';

const RolesPermissions = () => {
  return (
    <AdminLayout>
      <AdminPageHeader
        title="Roles & Permissions"
        description="Configure what each role can access"
      />
      <Card>
        <CardContent className="pt-6">
          <PermissionMatrix />
        </CardContent>
      </Card>
    </AdminLayout>
  );
};

export default RolesPermissions;
