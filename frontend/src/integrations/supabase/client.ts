// Connects the app to the self-hosted Laravel backend. Laravel speaks the Supabase HTTP API,
// so every `supabase.from()/rpc()/auth/storage/functions` call works unchanged.
import { createClient } from '@supabase/supabase-js';
import type { Database } from './types';
import { BACKEND_PUBLIC_KEY, BACKEND_URL, backendFetch } from './backend';

// Import the supabase client like this:
// import { supabase } from "@/integrations/supabase/client";

// Some in-app browsers (Facebook/Instagram on some phones, private modes) block storage: reading
// window.localStorage throws there. The site must still work, so sign-in then lives in memory.
function browserStorage(): Storage | undefined {
  if (typeof window === 'undefined') return undefined;
  try {
    const s = window.localStorage;
    const k = '__zb_probe__';
    s.setItem(k, '1');
    s.removeItem(k);
    return s;
  } catch {
    const mem = new Map<string, string>();
    return {
      get length() { return mem.size; },
      clear: () => mem.clear(),
      getItem: (key: string) => (mem.has(key) ? mem.get(key)! : null),
      key: (i: number) => [...mem.keys()][i] ?? null,
      removeItem: (key: string) => { mem.delete(key); },
      setItem: (key: string, value: string) => { mem.set(key, String(value)); },
    } as Storage;
  }
}

export const supabase = createClient<Database>(BACKEND_URL, BACKEND_PUBLIC_KEY, {
  auth: {
    storage: browserStorage(),
    persistSession: true,
    autoRefreshToken: true,
  },
  global: { fetch: backendFetch },
});
