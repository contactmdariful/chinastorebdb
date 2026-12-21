import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { toast } from 'sonner';
import { useAuth } from '@/contexts/AuthContext';
import { invokeTeam } from '@/lib/teamFunction';
import { logActivity } from '@/lib/activityLogger';

const ROLE_LABELS: [string, string][] = [
  ['super_admin', 'Super Admin'],
  ['admin', 'Admin'],
  ['manager', 'Store Manager'],
  ['staff', 'Staff'],
  ['support', 'Support'],
  ['technical', 'Technical'],
];

export interface OwnProfile {
  user_id: string;
  email: string;
  display_name: string | null;
  full_name: string | null;
  phone: string | null;
  avatar_url: string | null;
  designation: string | null;
  address: string | null;
  emergency_contact: string | null;
  notes: string | null;
  roles: string[];
}

export type OwnProfileUpdate = Partial<Pick<OwnProfile, 'display_name' | 'phone' | 'avatar_url' | 'designation' | 'address' | 'emergency_contact' | 'notes'>>;

const OWN_PROFILE_KEY = 'admin-own-profile';

/** The signed-in team member's own profile (every team member may read and edit their own). */
export function useOwnProfile() {
  const { user, userRoles } = useAuth();
  return useQuery({
    queryKey: [OWN_PROFILE_KEY, user?.id],
    enabled: !!user && userRoles.length > 0,
    staleTime: 10 * 60_000,
    queryFn: async () => (await invokeTeam<{ profile: OwnProfile }>({ action: 'get_own_profile' })).profile,
  });
}

export function useUpdateOwnProfile() {
  const client = useQueryClient();
  return useMutation({
    mutationFn: async (data: OwnProfileUpdate) => (await invokeTeam<{ profile: OwnProfile }>({ action: 'update_own_profile', ...data })).profile,
    onSuccess: (_profile, data) => {
      client.invalidateQueries({ queryKey: [OWN_PROFILE_KEY] });
      client.invalidateQueries({ queryKey: ['team-members'] });
      logActivity({ action: 'update', entityType: 'own_profile', details: { fields: Object.keys(data) } });
    },
  });
}

export function useChangeOwnPassword() {
  return useMutation({
    mutationFn: (data: { current_password: string; new_password: string }) => invokeTeam({ action: 'change_own_password', ...data }),
    onSuccess: () => {
      toast.success('Password changed');
      logActivity({ action: 'update', entityType: 'own_password' });
    },
  });
}

/** Name, role label, initials and photo for the admin header and sidebar. */
export function useAdminProfile() {
  const { user, userRoles } = useAuth();
  const { data: profile } = useOwnProfile();

  const meta = (user?.user_metadata || {}) as { display_name?: string; full_name?: string; name?: string };
  const email = user?.email || '';
  const name = profile?.display_name || profile?.full_name || meta.display_name || meta.full_name || meta.name || email.split('@')[0] || 'Admin';
  const role = ROLE_LABELS.find(([key]) => userRoles.includes(key))?.[1] || 'Team Member';
  const initials = name
    .split(/[\s._-]+/)
    .filter(Boolean)
    .slice(0, 2)
    .map((p) => p[0]!.toUpperCase())
    .join('') || 'AD';

  return { name, email, role, initials, avatarUrl: profile?.avatar_url || null, designation: profile?.designation || null };
}
