/** Queueing events is immediate, and so is the Pixel download (async: it never blocks the page). A visitor who
 *  leaves within seconds must still be counted (Meta's Landing Page View needs the Pixel's own PageView). */
export function scheduleMetaPixelLoad(load: () => Promise<void>): () => void {
  let cancelled = false;
  queueMicrotask(() => { if (!cancelled) void load(); });
  return () => { cancelled = true; };
}
