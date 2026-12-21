import { FunctionsHttpError } from '@supabase/supabase-js';
import { supabase } from '@/integrations/supabase/client';

/**
 * Calls the manage-team function and throws its own error message ("Current password is wrong",
 * "Phone is too long", …) instead of supabase-js's generic "Edge Function returned a non-2xx status code".
 */
export async function invokeTeam<T = Record<string, unknown>>(body: Record<string, unknown>): Promise<T> {
  return invokeFunction<T>('manage-team', body);
}

/** Any backend function, throwing the function's own error text. */
export async function invokeFunction<T = Record<string, unknown>>(name: string, body: Record<string, unknown>): Promise<T> {
  const { data, error } = await supabase.functions.invoke(name, { body });
  if (error) {
    let message = error.message;
    if (error instanceof FunctionsHttpError) {
      try {
        const parsed = await error.context.clone().json();
        message = parsed?.error || parsed?.message || message;
      } catch {
        try { message = (await error.context.text()) || message; } catch { /* keep the generic text */ }
      }
    }
    throw new Error(message);
  }
  if (data && typeof data === 'object' && 'error' in data && (data as { error?: string }).error) {
    throw new Error((data as { error: string }).error);
  }
  return data as T;
}
