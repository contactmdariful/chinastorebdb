import { useEffect, useRef, useState } from 'react';
import { useQueryClient } from '@tanstack/react-query';
import { refreshAdminCourier } from '@/lib/adminCourier';

/** Most phones fetched automatically per visible page; each phone is tried once per session. */
export const AUTO_RATING_LIMIT = 10;

/**
 * Fills missing courier ratings for the visible orders without a manual refresh.
 * Covers orders that existed before checkout warmed the rating, manual admin orders and
 * a warm-up that failed. Uses the server cache (no forced provider call), runs one phone at a
 * time, and never retries a phone in the same session, so it cannot loop or burst requests.
 */
export function useAutoCourierRatings(opts: {
  accountId: string | undefined;
  phones: string[];
  cachedPhones: Set<string>;
  ready: boolean;
  refresh?: typeof refreshAdminCourier;
}) {
  const { accountId, phones, cachedPhones, ready } = opts;
  const refresh = opts.refresh ?? refreshAdminCourier;
  const queryClient = useQueryClient();
  const attempted = useRef(new Set<string>());
  const [pending, setPending] = useState<Set<string>>(() => new Set());
  const key = phones.filter(p => !cachedPhones.has(p)).join('|');

  useEffect(() => {
    if (!accountId || !ready) return;
    const missing = phones.filter(p => !cachedPhones.has(p) && !attempted.current.has(`${accountId}:${p}`)).slice(0, AUTO_RATING_LIMIT);
    if (missing.length === 0) return;
    missing.forEach(p => attempted.current.add(`${accountId}:${p}`));
    // The bounded loop always finishes (no cancellation), so a phone marked as attempted is really fetched.
    setPending(prev => new Set([...prev, ...missing]));
    (async () => {
      let filled = false;
      for (const phone of missing) {
        try { await refresh(phone, accountId, false); filled = true; } catch { /* the row stays unavailable; manual refresh still works */ }
        setPending(prev => { const next = new Set(prev); next.delete(phone); return next; });
      }
      if (filled) await queryClient.invalidateQueries({ queryKey: ['fraud-cache-ratings', accountId] });
    })();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [accountId, ready, key]);

  return pending;
}
