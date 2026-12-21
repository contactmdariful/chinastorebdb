import { supabase } from '@/integrations/supabase/client';

interface LogActivityParams {
  action: string;
  entityType: string;
  entityId?: string;
  details?: Record<string, any>;
}

export const logActivity = async ({ action, entityType, entityId, details }: LogActivityParams) => {
  try {
    const { data: { user } } = await supabase.auth.getUser();
    if (!user) return;

    // Get display name from team_profiles
    const { data: profile } = await supabase
      .from('team_profiles')
      .select('display_name')
      .eq('user_id', user.id)
      .maybeSingle();

    await supabase.from('activity_logs' as any).insert({
      user_id: user.id,
      action,
      entity_type: entityType,
      entity_id: entityId || null,
      // activity_logs has no user_name column: the name travels in details (shown by the Activity Log page)
      details: { ...(details || {}), user_name: profile?.display_name || user.email || 'Unknown' },
    });
  } catch (error) {
    console.error('Failed to log activity:', error);
  }
};
