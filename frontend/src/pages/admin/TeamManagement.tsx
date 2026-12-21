import { useState } from 'react';
import AdminLayout from '@/components/admin/AdminLayout';
import AdminPageHeader from '@/components/admin/AdminPageHeader';
import { useTeam } from '@/hooks/useTeam';
import { useAuth } from '@/contexts/AuthContext';
import TeamMemberForm from '@/components/admin/TeamMemberForm';
import StaffProfileModal from '@/components/admin/StaffProfileModal';
import { Button } from '@/components/ui/button';
import { Badge } from '@/components/ui/badge';
import { Card, CardContent } from '@/components/ui/card';
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from '@/components/ui/table';
import { DropdownMenu, DropdownMenuContent, DropdownMenuItem, DropdownMenuTrigger } from '@/components/ui/dropdown-menu';
import { AlertDialog, AlertDialogAction, AlertDialogCancel, AlertDialogContent, AlertDialogDescription, AlertDialogFooter, AlertDialogHeader, AlertDialogTitle } from '@/components/ui/alert-dialog';
import { UserPlus, MoreHorizontal, Shield, ShieldOff, Trash2, Loader2, KeyRound, UserCog } from 'lucide-react';
import UserPermissionModal from '@/components/admin/UserPermissionModal';

const ROLE_COLORS: Record<string, string> = {
  super_admin: 'bg-red-100 text-red-800 dark:bg-red-900 dark:text-red-200',
  admin: 'bg-blue-100 text-blue-800 dark:bg-blue-900 dark:text-blue-200',
  manager: 'bg-green-100 text-green-800 dark:bg-green-900 dark:text-green-200',
  support: 'bg-yellow-100 text-yellow-800 dark:bg-yellow-900 dark:text-yellow-200',
  technical: 'bg-purple-100 text-purple-800 dark:bg-purple-900 dark:text-purple-200',
};

const ROLE_LABELS: Record<string, string> = {
  super_admin: 'Super Admin',
  admin: 'Admin',
  manager: 'Manager',
  support: 'Support',
  technical: 'Technical',
};

const TeamManagement = () => {
  const { team, isLoading, inviteMember, updateMember, updateProfile, resetPassword, updateEmail, removeMember } = useTeam();
  const { user: currentUser } = useAuth();
  const [showForm, setShowForm] = useState(false);
  const [deleteUserId, setDeleteUserId] = useState<string | null>(null);
  const [permissionTarget, setPermissionTarget] = useState<{ userId: string; roles: string[]; name: string } | null>(null);
  const [profileTarget, setProfileTarget] = useState<typeof team[number] | null>(null);

  const handleInvite = (data: { email: string; password: string; role: string; display_name?: string }) => {
    inviteMember.mutate(data, {
      onSuccess: () => setShowForm(false),
    });
  };

  const handleToggleActive = (userId: string, currentActive: boolean) => {
    updateMember.mutate({ user_id: userId, is_active: !currentActive });
  };

  const handleRemove = () => {
    if (deleteUserId) {
      removeMember.mutate(deleteUserId, {
        onSuccess: () => setDeleteUserId(null),
      });
    }
  };

  return (
    <AdminLayout>
      <AdminPageHeader
        title="Team Management"
        description="Manage your team members and their roles"
      >
        <Button onClick={() => setShowForm(true)} className="gap-2">
          <UserPlus className="h-4 w-4" />
          Add Member
        </Button>
      </AdminPageHeader>

      <Card>
        <CardContent className="p-0">
          {isLoading ? (
            <div className="flex items-center justify-center py-12">
              <Loader2 className="h-8 w-8 animate-spin text-primary" />
            </div>
          ) : team.length === 0 ? (
            <div className="text-center py-12 text-muted-foreground">
              No team members found
            </div>
          ) : (
            <div className="overflow-x-auto">
            <Table>
              <TableHeader>
                <TableRow>
                  <TableHead>Name</TableHead>
                  <TableHead className="hidden md:table-cell">Designation</TableHead>
                  <TableHead className="hidden md:table-cell">Phone</TableHead>
                  <TableHead>Roles</TableHead>
                  <TableHead>Status</TableHead>
                  <TableHead className="w-[60px]"></TableHead>
                </TableRow>
              </TableHeader>
              <TableBody>
                {team.map((member) => {
                  const isSelf = member.user_id === currentUser?.id;
                  const isSuperAdmin = member.roles.includes('super_admin');
                  
                  return (
                    <TableRow key={member.user_id}>
                      <TableCell>
                        <button
                          className="text-left hover:underline"
                          onClick={() => setProfileTarget(member)}
                        >
                          <p className="font-medium">{member.display_name || 'Unnamed'}</p>
                          <p className="text-xs text-muted-foreground">{member.email || member.user_id.slice(0, 8) + '...'}</p>
                        </button>
                      </TableCell>
                      <TableCell className="hidden md:table-cell text-muted-foreground">
                        {member.designation || '—'}
                      </TableCell>
                      <TableCell className="hidden md:table-cell text-muted-foreground">
                        {member.phone || '—'}
                      </TableCell>
                      <TableCell>
                        <div className="flex flex-wrap gap-1">
                          {member.roles.map((role) => (
                            <Badge key={role} variant="secondary" className={ROLE_COLORS[role] || ''}>
                              {ROLE_LABELS[role] || role}
                            </Badge>
                          ))}
                        </div>
                      </TableCell>
                      <TableCell>
                        <Badge variant={member.is_active ? 'default' : 'destructive'}>
                          {member.is_active ? 'Active' : 'Inactive'}
                        </Badge>
                      </TableCell>
                      <TableCell>
                        {!isSelf && !isSuperAdmin && (
                          <DropdownMenu>
                            <DropdownMenuTrigger asChild>
                              <Button variant="ghost" size="icon">
                                <MoreHorizontal className="h-4 w-4" />
                              </Button>
                            </DropdownMenuTrigger>
                            <DropdownMenuContent align="end">
                              <DropdownMenuItem onClick={() => setProfileTarget(member)}>
                                <UserCog className="mr-2 h-4 w-4" /> View/Edit Profile
                              </DropdownMenuItem>
                              <DropdownMenuItem onClick={() => handleToggleActive(member.user_id, member.is_active)}>
                                {member.is_active ? (
                                  <><ShieldOff className="mr-2 h-4 w-4" /> Deactivate</>
                                ) : (
                                  <><Shield className="mr-2 h-4 w-4" /> Activate</>
                                )}
                              </DropdownMenuItem>
                              <DropdownMenuItem
                                onClick={() => setPermissionTarget({
                                  userId: member.user_id,
                                  roles: member.roles,
                                  name: member.display_name || 'Unnamed',
                                })}
                              >
                                <KeyRound className="mr-2 h-4 w-4" /> Manage Permissions
                              </DropdownMenuItem>
                              <DropdownMenuItem
                                className="text-destructive"
                                onClick={() => setDeleteUserId(member.user_id)}
                              >
                                <Trash2 className="mr-2 h-4 w-4" /> Remove
                              </DropdownMenuItem>
                            </DropdownMenuContent>
                          </DropdownMenu>
                        )}
                      </TableCell>
                    </TableRow>
                  );
                })}
              </TableBody>
            </Table>
            </div>
          )}
        </CardContent>
      </Card>

      <TeamMemberForm
        open={showForm}
        onOpenChange={setShowForm}
        onSubmit={handleInvite}
        isLoading={inviteMember.isPending}
      />

      <AlertDialog open={!!deleteUserId} onOpenChange={(open) => !open && setDeleteUserId(null)}>
        <AlertDialogContent>
          <AlertDialogHeader>
            <AlertDialogTitle>Remove Team Member?</AlertDialogTitle>
            <AlertDialogDescription>
              This will remove the member's roles and access. This action cannot be undone.
            </AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter>
            <AlertDialogCancel>Cancel</AlertDialogCancel>
            <AlertDialogAction onClick={handleRemove} className="bg-destructive text-destructive-foreground hover:bg-destructive/90">
              Remove
            </AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>

      {permissionTarget && (
        <UserPermissionModal
          open={!!permissionTarget}
          onOpenChange={(open) => !open && setPermissionTarget(null)}
          userId={permissionTarget.userId}
          userRoles={permissionTarget.roles}
          displayName={permissionTarget.name}
        />
      )}

      {profileTarget && (
        <StaffProfileModal
          key={profileTarget.user_id}
          open={!!profileTarget}
          onOpenChange={(open) => !open && setProfileTarget(null)}
          member={team.find((m) => m.user_id === profileTarget.user_id) || profileTarget}
          onUpdateProfile={(data) => updateProfile.mutate(data)}
          onResetPassword={(data) => resetPassword.mutate(data)}
          onUpdateEmail={(data) => updateEmail.mutate(data)}
          onToggleActive={handleToggleActive}
          isUpdating={updateProfile.isPending || resetPassword.isPending || updateEmail.isPending}
        />
      )}
    </AdminLayout>
  );
};

export default TeamManagement;
