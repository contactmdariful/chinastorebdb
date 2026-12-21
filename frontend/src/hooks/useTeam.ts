import { useQuery, useMutation, useQueryClient } from '@tanstack/react-query';
import { supabase } from '@/integrations/supabase/client';
import { toast } from 'sonner';
import { logActivity } from '@/lib/activityLogger';
import { invokeTeam } from '@/lib/teamFunction';

interface TeamMember {
  user_id: string;
  email: string;
  display_name: string | null;
  phone: string | null;
  avatar_url: string | null;
  is_active: boolean;
  roles: string[];
  created_at: string;
  address: string | null;
  designation: string | null;
  emergency_contact: string | null;
  notes: string | null;
}

export const useTeam = () => {
  const queryClient = useQueryClient();

  const teamQuery = useQuery({
    queryKey: ['team-members'],
    queryFn: async (): Promise<TeamMember[]> => {
      const { data: roles, error: rolesError } = await supabase
        .from('user_roles')
        .select('user_id, role');
      
      if (rolesError) throw rolesError;
      
      const { data: profiles, error: profilesError } = await supabase
        .from('team_profiles')
        .select('*');
      
      if (profilesError) throw profilesError;

      const userRolesMap = new Map<string, string[]>();
      const userIds = new Set<string>();
      
      roles?.forEach((r: any) => {
        userIds.add(r.user_id);
        const existing = userRolesMap.get(r.user_id) || [];
        existing.push(r.role);
        userRolesMap.set(r.user_id, existing);
      });

      // Fetch emails from edge function
      const userIdsArr = [...userIds];
      let emailMap: Record<string, string> = {};
      if (userIdsArr.length > 0) {
        try {
          const { data: emailResult } = await supabase.functions.invoke('manage-team', {
            body: { action: 'get_emails', user_ids: userIdsArr },
          });
          emailMap = emailResult?.emails || {};
        } catch {
          // Silently fail — emails will be empty
        }
      }

      const members: TeamMember[] = [];
      const profilesMap = new Map(profiles?.map((p: any) => [p.user_id, p]) || []);

      userIds.forEach((userId) => {
        const profile = profilesMap.get(userId) as any;
        members.push({
          user_id: userId,
          email: emailMap[userId] || '',
          display_name: profile?.display_name || null,
          phone: profile?.phone || null,
          avatar_url: profile?.avatar_url || null,
          is_active: profile?.is_active ?? true,
          roles: userRolesMap.get(userId) || [],
          created_at: profile?.created_at || '',
          address: profile?.address || null,
          designation: profile?.designation || null,
          emergency_contact: profile?.emergency_contact || null,
          notes: profile?.notes || null,
        });
      });

      return members;
    },
  });

  const inviteMember = useMutation({
    mutationFn: async (data: { email: string; password: string; role: string; display_name?: string }) => {
      return invokeTeam({ action: 'invite', ...data });
    },
    onSuccess: (_, variables) => {
      queryClient.invalidateQueries({ queryKey: ['team-members'] });
      toast.success('Team member invited successfully');
      logActivity({ action: 'create', entityType: 'team', details: { email: variables.email, role: variables.role } });
    },
    onError: (error: Error) => {
      toast.error(error.message || 'Failed to invite team member');
    },
  });

  const updateMember = useMutation({
    mutationFn: async (data: { user_id: string; role?: string; is_active?: boolean; display_name?: string }) => {
      return invokeTeam({ action: 'update', ...data });
    },
    onSuccess: (_, variables) => {
      queryClient.invalidateQueries({ queryKey: ['team-members'] });
      queryClient.invalidateQueries({ queryKey: ['admin-own-profile'] });
      toast.success('Team member updated successfully');
      logActivity({ action: 'update', entityType: 'team', entityId: variables.user_id, details: variables });
    },
    onError: (error: Error) => {
      toast.error(error.message || 'Failed to update team member');
    },
  });

  const updateProfile = useMutation({
    mutationFn: async (data: {
      user_id: string;
      display_name?: string;
      phone?: string;
      address?: string;
      designation?: string;
      emergency_contact?: string;
      notes?: string;
      avatar_url?: string;
    }) => {
      return invokeTeam({ action: 'update_profile', ...data });
    },
    onSuccess: (_, variables) => {
      queryClient.invalidateQueries({ queryKey: ['team-members'] });
      queryClient.invalidateQueries({ queryKey: ['admin-own-profile'] });
      toast.success('Profile updated successfully');
      logActivity({ action: 'update', entityType: 'team_profile', entityId: variables.user_id, details: variables });
    },
    onError: (error: Error) => {
      toast.error(error.message || 'Failed to update profile');
    },
  });

  const resetPassword = useMutation({
    mutationFn: async (data: { user_id: string; new_password: string }) => {
      return invokeTeam({ action: 'reset_password', ...data });
    },
    onSuccess: (_, variables) => {
      toast.success('Password reset successfully');
      logActivity({ action: 'update', entityType: 'team_password', entityId: variables.user_id });
    },
    onError: (error: Error) => {
      toast.error(error.message || 'Failed to reset password');
    },
  });

  const updateEmail = useMutation({
    mutationFn: async (data: { user_id: string; new_email: string }) => {
      return invokeTeam({ action: 'update_email', ...data });
    },
    onSuccess: (_, variables) => {
      queryClient.invalidateQueries({ queryKey: ['team-members'] });
      toast.success('Email updated successfully');
      logActivity({ action: 'update', entityType: 'team_email', entityId: variables.user_id, details: { new_email: variables.new_email } });
    },
    onError: (error: Error) => {
      toast.error(error.message || 'Failed to update email');
    },
  });

  const removeMember = useMutation({
    mutationFn: async (userId: string) => {
      return invokeTeam({ action: 'remove', user_id: userId });
    },
    onSuccess: (_, userId) => {
      queryClient.invalidateQueries({ queryKey: ['team-members'] });
      toast.success('Team member removed');
      logActivity({ action: 'delete', entityType: 'team', entityId: userId });
    },
    onError: (error: Error) => {
      toast.error(error.message || 'Failed to remove team member');
    },
  });

  return {
    team: teamQuery.data || [],
    isLoading: teamQuery.isLoading,
    error: teamQuery.error,
    inviteMember,
    updateMember,
    updateProfile,
    resetPassword,
    updateEmail,
    removeMember,
  };
};
