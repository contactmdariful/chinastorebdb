/**
 * Runs at most `limit` tasks at once; the rest wait their turn (FIFO).
 * Used for admin secondary reads: on the small database a burst of ~10 parallel requests made
 * each one open a fresh connection after idle periods (measured 3.5–6 s each, even a count on an
 * empty table took 5 s); a couple at a time reuse warm connections. Results/errors are unchanged.
 */
export function createRequestGate(limit: number) {
  let active = 0;
  const waiting: Array<() => void> = [];
  const next = () => {
    if (active >= limit) return;
    const start = waiting.shift();
    if (start) { active++; start(); }
  };
  return function run<T>(task: () => Promise<T>): Promise<T> {
    return new Promise<T>((resolve, reject) => {
      waiting.push(() => {
        task().then(resolve, reject).finally(() => { active--; next(); });
      });
      next();
    });
  };
}

/** Shared by the admin dashboard's secondary cards. */
export const adminSecondaryGate = createRequestGate(2);
