import { useCallback, useEffect, useRef, useState } from 'react';
import { useQuery } from '@tanstack/react-query';
import { supabase } from '@/integrations/supabase/client';

export interface LockHolder { user_id: string; user_name: string; since?: string }
const BEAT_MS = 30_000;

/**
 * Staff order lock: while this order is open here, it belongs to this staff member. If someone else holds it, `holder`
 * is set and the page should be read-only. A closed tab or a dropped connection frees it within ~90 s. If the lock
 * service is unreachable the page is never blocked.
 */
export function useOrderLock(orderId: string | undefined) {
  const [holder, setHolder] = useState<LockHolder | null>(null);
  const [error, setError] = useState<string | null>(null);
  const idRef = useRef(orderId);
  idRef.current = orderId;

  const acquire = useCallback(async (force = false) => {
    const id = idRef.current;
    if (!id) return false;
    try {
      const { data, error: e } = await supabase.functions.invoke('order-lock', { body: { action: 'acquire', order_id: id, force } });
      if (e || !data) { setHolder(null); return true; }
      if (data.ok) { setHolder(null); setError(null); return true; }
      setHolder(data.holder ?? null);
      if (force) setError('Only a manager or admin can take over an order.');
      return false;
    } catch { setHolder(null); return true; }
  }, []);

  useEffect(() => {
    if (!orderId) return;
    void acquire();
    const t = window.setInterval(() => void acquire(), BEAT_MS);
    const onVisible = () => { if (document.visibilityState === 'visible') void acquire(); };
    document.addEventListener('visibilitychange', onVisible);
    return () => {
      window.clearInterval(t);
      document.removeEventListener('visibilitychange', onVisible);
      void supabase.functions.invoke('order-lock', { body: { action: 'release', order_id: orderId } }).catch(() => undefined);
    };
  }, [orderId, acquire]);

  return { holder, locked: !!holder, error, takeOver: () => acquire(true) };
}

export interface LiveLock { order_id: string; user_id: string; user_name: string; mine: boolean }

/** Every live lock (who is working on which order), refreshed every 15 s for the orders list. */
export function useOrderLocks(enabled = true) {
  return useQuery({
    queryKey: ['order-locks'],
    enabled,
    refetchInterval: 15_000,
    staleTime: 10_000,
    queryFn: async () => {
      const { data, error } = await supabase.functions.invoke('order-lock', { body: { action: 'list' } });
      if (error) return [] as LiveLock[];
      return ((data?.locks ?? []) as LiveLock[]);
    },
  });
}
