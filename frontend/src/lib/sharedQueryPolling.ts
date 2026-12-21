import type { QueryClient } from '@tanstack/react-query';

export const ADMIN_POLL_MS = 60_000;
const clients = new WeakMap<QueryClient, Map<string, { users: number; stop: () => void }>>();

/** One visible-tab timer per query/client, even with desktop/mobile observers. */
export function subscribeQueryPolling(client: QueryClient, key: string) {
  let entries = clients.get(client);
  if (!entries) {
    entries = new Map();
    clients.set(client, entries);
  }
  const existing = entries.get(key);
  if (existing) existing.users += 1;
  else {
    const refresh = () => {
      if (document.visibilityState !== 'visible') return;
      void client.invalidateQueries({ queryKey: [key] }, { cancelRefetch: false });
    };
    const timer = window.setInterval(refresh, ADMIN_POLL_MS);
    document.addEventListener('visibilitychange', refresh);
    entries.set(key, { users: 1, stop: () => {
      window.clearInterval(timer);
      document.removeEventListener('visibilitychange', refresh);
    } });
  }
  let disposed = false;
  return () => {
    if (disposed) return;
    disposed = true;
    const entry = entries.get(key);
    if (!entry) return;
    entry.users -= 1;
    if (entry.users === 0) {
      entry.stop();
      entries.delete(key);
    }
  };
}