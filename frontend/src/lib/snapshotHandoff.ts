/**
 * Prerendered pages are replaced (never hydrated) on React's first commit.
 * Before that commit we make sure the replacement cannot blank the page:
 *
 *  1. the current route's lazy chunk is loaded, so the first commit renders
 *     the page instead of the empty route fallback; and
 *  2. the snapshot's priority image (hero banner / product photo) has painted,
 *     so the client's identical image is not counted as a later, second LCP.
 *
 * Both waits are bounded. Without a matching snapshot nothing is awaited.
 */
export const HANDOFF_IMAGE_BUDGET_MS = 2500;
export const HANDOFF_ROUTE_BUDGET_MS = 4000;

type Options = {
  root: HTMLElement;
  path?: string;
  preloadRoute?: (path: string) => Promise<unknown> | undefined;
  imageBudgetMs?: number;
  routeBudgetMs?: number;
};

const timeout = (ms: number) => new Promise<void>((resolve) => setTimeout(resolve, ms));

const nextPaint = () => new Promise<void>((resolve) => {
  if (typeof requestAnimationFrame !== 'function') return resolve();
  requestAnimationFrame(() => requestAnimationFrame(() => resolve()));
});

/** The snapshot belongs to this URL (hosting may serve the homepage for others). */
export function snapshotMatchesPath(doc: Document, path: string): boolean {
  const href = doc.querySelector<HTMLLinkElement>('link[rel="canonical"]')?.getAttribute('href');
  if (!href) return false;
  try {
    const canonical = new URL(href, 'https://placeholder.invalid').pathname.replace(/\/+$/, '') || '/';
    const current = path.replace(/\/+$/, '') || '/';
    return canonical === current;
  } catch {
    return false;
  }
}

function imagePainted(img: HTMLImageElement): Promise<void> {
  if (img.complete) return nextPaint();
  return new Promise<void>((resolve) => {
    const done = () => {
      img.removeEventListener('load', done);
      img.removeEventListener('error', done);
      resolve();
    };
    img.addEventListener('load', done);
    img.addEventListener('error', done);
  }).then(nextPaint);
}

export async function prepareSnapshotHandoff({
  root,
  path = window.location.pathname,
  preloadRoute,
  imageBudgetMs = HANDOFF_IMAGE_BUDGET_MS,
  routeBudgetMs = HANDOFF_ROUTE_BUDGET_MS,
}: Options): Promise<void> {
  if (root.childElementCount === 0) return;
  const waits: Promise<unknown>[] = [];

  const route = preloadRoute?.(path);
  if (route) waits.push(Promise.race([route, timeout(routeBudgetMs)]));

  if (snapshotMatchesPath(root.ownerDocument, path)) {
    const img = root.querySelector<HTMLImageElement>('img[fetchpriority="high"]');
    if (img) waits.push(Promise.race([imagePainted(img), timeout(imageBudgetMs)]));
  }

  await Promise.all(waits).catch(() => undefined);
}
