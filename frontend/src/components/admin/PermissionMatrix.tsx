import { useState, useEffect, Fragment } from 'react';
import { useQuery, useMutation, useQueryClient } from '@tanstack/react-query';
import { supabase } from '@/integrations/supabase/client';
import { Checkbox } from '@/components/ui/checkbox';
import { Badge } from '@/components/ui/badge';
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card';
import { Loader2 } from 'lucide-react';
import { toast } from 'sonner';

const ROLE_LABELS: Record<string, string> = {
  admin: 'Admin',
  manager: 'Manager',
  support: 'Support',
  technical: 'Technical',
  staff: 'Staff (Legacy)',
};

const ROLE_COLORS: Record<string, string> = {
  admin: 'bg-blue-500',
  manager: 'bg-green-500',
  support: 'bg-yellow-500',
  technical: 'bg-purple-500',
  staff: 'bg-gray-500',
};

const EDITABLE_ROLES = ['admin', 'manager', 'support', 'technical'];

const PermissionMatrix = () => {
  const queryClient = useQueryClient();

  const { data: permissions = [], isLoading: permLoading } = useQuery({
    queryKey: ['permissions'],
    queryFn: async () => {
      const { data, error } = await supabase
        .from('permissions')
        .select('*')
        .order('group_name')
        .order('key');
      if (error) throw error;
      return data as any[];
    },
  });

  const { data: rolePermissions = [], isLoading: rpLoading } = useQuery({
    queryKey: ['role-permissions'],
    queryFn: async () => {
      const { data, error } = await supabase
        .from('role_permissions')
        .select('*');
      if (error) throw error;
      return data as any[];
    },
  });

  const togglePermission = useMutation({
    mutationFn: async ({ role, permissionKey, enabled }: { role: string; permissionKey: string; enabled: boolean }) => {
      if (enabled) {
        const { error } = await supabase
          .from('role_permissions')
          .insert({ role, permission_key: permissionKey } as any);
        if (error) throw error;
      } else {
        const { error } = await supabase
          .from('role_permissions')
          .delete()
          .eq('role', role as any)
          .eq('permission_key', permissionKey);
        if (error) throw error;
      }
    },
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ['role-permissions'] });
    },
    onError: (error: Error) => {
      toast.error('Failed to update permission: ' + error.message);
    },
  });

  if (permLoading || rpLoading) {
    return (
      <div className="flex items-center justify-center py-12">
        <Loader2 className="h-8 w-8 animate-spin text-primary" />
      </div>
    );
  }

  // Group permissions
  const groups = permissions.reduce((acc: Record<string, any[]>, perm) => {
    const group = perm.group_name;
    if (!acc[group]) acc[group] = [];
    acc[group].push(perm);
    return acc;
  }, {});

  const hasRolePermission = (role: string, permKey: string) => {
    return rolePermissions.some((rp: any) => rp.role === role && rp.permission_key === permKey);
  };

  return (
    <div className="space-y-6">
      {/* Role Legend */}
      <div className="flex flex-wrap gap-2">
        {EDITABLE_ROLES.map((role) => (
          <Badge key={role} variant="outline" className="gap-1.5">
            <div className={`h-2.5 w-2.5 rounded-full ${ROLE_COLORS[role]}`} />
            {ROLE_LABELS[role]}
          </Badge>
        ))}
      </div>

      {/* Permission Groups */}
      <div className="overflow-x-auto">
        <table className="w-full text-sm">
          <thead>
            <tr className="border-b">
              <th className="text-left py-3 px-4 font-medium text-muted-foreground">Permission</th>
              {EDITABLE_ROLES.map((role) => (
                <th key={role} className="text-center py-3 px-3 font-medium text-muted-foreground min-w-[80px]">
                  {ROLE_LABELS[role]}
                </th>
              ))}
            </tr>
          </thead>
          <tbody>
            {Object.entries(groups).map(([groupName, perms]: [string, any[]]) => (
              <Fragment key={groupName}>
                <tr>
                  <td colSpan={EDITABLE_ROLES.length + 1} className="pt-4 pb-2 px-4">
                    <span className="text-xs font-semibold uppercase tracking-wider text-primary">
                      {groupName}
                    </span>
                  </td>
                </tr>
                {perms.map((perm: any) => (
                  <tr key={perm.key} className="border-b border-border/50 hover:bg-muted/30">
                    <td className="py-2.5 px-4 text-foreground">{perm.label}</td>
                    {EDITABLE_ROLES.map((role) => (
                      <td key={`${role}-${perm.key}`} className="text-center py-2.5 px-3">
                        <Checkbox
                          checked={hasRolePermission(role, perm.key)}
                          onCheckedChange={(checked) => {
                            togglePermission.mutate({
                              role,
                              permissionKey: perm.key,
                              enabled: !!checked,
                            });
                          }}
                          disabled={togglePermission.isPending}
                        />
                      </td>
                    ))}
                  </tr>
                ))}
              </Fragment>
            ))}
          </tbody>
        </table>
      </div>
    </div>
  );
};

export default PermissionMatrix;
