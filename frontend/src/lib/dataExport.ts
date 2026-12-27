import { useCallback } from 'react';
import { toast } from 'sonner';
import { useAuth } from '@/contexts/AuthContext';
import { supabase } from '@/integrations/supabase/client';

export const EXPORT_LOCKED_HINT = 'You need the "Download customer data" permission';

/**
 * Downloads that contain customer names or phone numbers: allowed only with the data.export permission, and
 * written to the activity log before the file is made. If the log line cannot be written, nothing is downloaded.
 */
export function useCustomerExport() {
  const { hasPermission } = useAuth();
  const allowed = hasPermission('data.export');
  const guard = useCallback(async (kind: string, rows: number, run: () => void) => {
    if (!allowed) return void toast.error(EXPORT_LOCKED_HINT);
    const { error } = await supabase.rpc('log_data_export' as never, { _kind: kind, _rows: rows } as never);
    if (error) return void toast.error('Download blocked: the export could not be logged. Try again.');
    run();
  }, [allowed]);
  return { allowed, guard };
}
