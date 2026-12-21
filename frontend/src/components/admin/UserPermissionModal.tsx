import { useState, useEffect, useMemo } from 'react';
import { Dialog, DialogContent, DialogHeader, DialogTitle, DialogFooter, DialogDescription } from '@/components/ui/dialog';
import { Button } from '@/components/ui/button';
import { Badge } from '@/components/ui/badge';
import { ScrollArea } from '@/components/ui/scroll-area';
import { supabase } from '@/integrations/supabase/client';
import { toast } from 'sonner';
import { Loader2, Check, X, RotateCcw } from 'lucide-react';

interface Permission {
  key: string;
  label: string;
  group_name: string;
}

interface UserOverride {
  permission_key: string;
  override_type: 'grant' | 'revoke';
}

type OverrideState = 'default' | 'grant' | 'revoke';

interface UserPermissionModalProps {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  userId: string;
  userRoles: string[];
  displayName: string;
}

const UserPermissionModal = ({ open, onOpenChange, userId, userRoles, displayName }: UserPermissionModalProps) => {
  const [allPermissions, setAllPermissions] = useState<Permission[]>([]);
  const [rolePermissionKeys, setRolePermissionKeys] = useState<Set<string>>(new Set());
  const [overrides, setOverrides] = useState<Record<string, OverrideState>>({});
  const [originalOverrides, setOriginalOverrides] = useState<Record<string, OverrideState>>({});
  const [isLoading, setIsLoading] = useState(true);
  const [isSaving, setIsSaving] = useState(false);

  useEffect(() => {
    if (!open) return;
    loadData();
  }, [open, userId]);

  const loadData = async () => {
    setIsLoading(true);
    try {
      // Fetch all permissions, role permissions, and user overrides in parallel
      const [permsRes, rolePermsRes, userPermsRes] = await Promise.all([
        supabase.from('permissions').select('key, label, group_name').order('group_name').order('label'),
        supabase.from('role_permissions').select('permission_key').in('role', userRoles as any),
        supabase.from('user_permissions').select('permission_key, override_type').eq('user_id', userId),
      ]);

      setAllPermissions(permsRes.data || []);
      setRolePermissionKeys(new Set((rolePermsRes.data || []).map((rp: any) => rp.permission_key)));

      const overrideMap: Record<string, OverrideState> = {};
      (userPermsRes.data || []).forEach((up: any) => {
        overrideMap[up.permission_key] = up.override_type as OverrideState;
      });
      setOverrides({ ...overrideMap });
      setOriginalOverrides({ ...overrideMap });
    } catch (err) {
      console.error('Error loading permissions:', err);
      toast.error('পারমিশন লোড করতে সমস্যা হয়েছে');
    } finally {
      setIsLoading(false);
    }
  };

  const groupedPermissions = useMemo(() => {
    const groups: Record<string, Permission[]> = {};
    allPermissions.forEach((p) => {
      if (!groups[p.group_name]) groups[p.group_name] = [];
      groups[p.group_name].push(p);
    });
    return groups;
  }, [allPermissions]);

  const cycleState = (key: string) => {
    const hasFromRole = rolePermissionKeys.has(key);
    const current = overrides[key] || 'default';

    let next: OverrideState;
    if (hasFromRole) {
      // Role has it: default -> revoke -> default
      next = current === 'default' ? 'revoke' : 'default';
    } else {
      // Role doesn't have it: default -> grant -> default
      next = current === 'default' ? 'grant' : 'default';
    }

    setOverrides((prev) => {
      const updated = { ...prev };
      if (next === 'default') {
        delete updated[key];
      } else {
        updated[key] = next;
      }
      return updated;
    });
  };

  const getEffectiveState = (key: string): { active: boolean; label: string; color: string } => {
    const hasFromRole = rolePermissionKeys.has(key);
    const override = overrides[key];

    if (override === 'revoke') return { active: false, label: 'Revoked', color: 'bg-destructive/10 text-destructive border-destructive/30' };
    if (override === 'grant') return { active: true, label: 'Granted', color: 'bg-green-100 text-green-800 dark:bg-green-900/30 dark:text-green-400 border-green-300 dark:border-green-700' };
    if (hasFromRole) return { active: true, label: 'From Role', color: 'bg-muted text-muted-foreground border-border' };
    return { active: false, label: 'No Access', color: 'bg-muted/50 text-muted-foreground/60 border-border/50' };
  };

  const hasChanges = useMemo(() => {
    const origKeys = Object.keys(originalOverrides);
    const currKeys = Object.keys(overrides);
    if (origKeys.length !== currKeys.length) return true;
    return origKeys.some((k) => originalOverrides[k] !== overrides[k]) || currKeys.some((k) => !originalOverrides[k]);
  }, [overrides, originalOverrides]);

  const handleSave = async () => {
    setIsSaving(true);
    try {
      // Delete all existing overrides for this user, then insert current ones
      await supabase.from('user_permissions').delete().eq('user_id', userId);

      const inserts = Object.entries(overrides).map(([permission_key, override_type]) => ({
        user_id: userId,
        permission: permission_key,
        permission_key,
        override_type,
      }));

      if (inserts.length > 0) {
        const { error } = await supabase.from('user_permissions').insert(inserts as any);
        if (error) throw error;
      }

      toast.success('পারমিশন আপডেট হয়েছে');
      setOriginalOverrides({ ...overrides });
      onOpenChange(false);
    } catch (err) {
      console.error('Error saving permissions:', err);
      toast.error('পারমিশন সেভ করতে সমস্যা হয়েছে');
    } finally {
      setIsSaving(false);
    }
  };

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="max-w-2xl max-h-[85vh] flex flex-col">
        <DialogHeader>
          <DialogTitle>Manage Permissions — {displayName}</DialogTitle>
          <DialogDescription>
            Click a permission to toggle its override. Role-based permissions are shown by default.
          </DialogDescription>
        </DialogHeader>

        {isLoading ? (
          <div className="flex items-center justify-center py-12">
            <Loader2 className="h-8 w-8 animate-spin text-primary" />
          </div>
        ) : (
          <ScrollArea className="flex-1 pr-4 -mr-4">
            <div className="space-y-6 pb-2">
              {Object.entries(groupedPermissions).map(([group, perms]) => (
                <div key={group}>
                  <h4 className="text-sm font-semibold text-muted-foreground uppercase tracking-wider mb-2">
                    {group}
                  </h4>
                  <div className="grid gap-1.5">
                    {perms.map((perm) => {
                      const state = getEffectiveState(perm.key);
                      return (
                        <button
                          key={perm.key}
                          type="button"
                          onClick={() => cycleState(perm.key)}
                          className={`flex items-center justify-between px-3 py-2 rounded-md border text-sm transition-colors hover:opacity-80 ${state.color}`}
                        >
                          <span className="flex items-center gap-2">
                            {state.active ? (
                              <Check className="h-3.5 w-3.5" />
                            ) : (
                              <X className="h-3.5 w-3.5 opacity-50" />
                            )}
                            {perm.label}
                          </span>
                          <Badge variant="outline" className="text-[10px] px-1.5 py-0">
                            {state.label}
                          </Badge>
                        </button>
                      );
                    })}
                  </div>
                </div>
              ))}
            </div>
          </ScrollArea>
        )}

        <DialogFooter className="gap-2 pt-2">
          <Button
            variant="outline"
            size="sm"
            onClick={() => setOverrides({ ...originalOverrides })}
            disabled={!hasChanges || isSaving}
          >
            <RotateCcw className="h-3.5 w-3.5 mr-1" />
            Reset
          </Button>
          <Button onClick={handleSave} disabled={!hasChanges || isSaving} size="sm">
            {isSaving && <Loader2 className="h-3.5 w-3.5 mr-1 animate-spin" />}
            Save Changes
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
};

export default UserPermissionModal;
