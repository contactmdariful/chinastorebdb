import { act } from 'react';
import { createRoot } from 'react-dom/client';
import { afterAll, afterEach, beforeAll, describe, expect, it, vi } from 'vitest';
import { lazyRoute } from '@/lib/lazyRoute';
import { prepareSnapshotHandoff, snapshotMatchesPath } from '@/lib/snapshotHandoff';

function setCanonical(href: string | null) {
  document.head.querySelectorAll('link[rel="canonical"]').forEach((l) => l.remove());
  if (!href) return;
  const link = document.createElement('link');
  link.rel = 'canonical';
  link.href = href;
  document.head.append(link);
}

describe('snapshot handoff', () => {
  beforeAll(() => vi.stubGlobal('IS_REACT_ACT_ENVIRONMENT', true));
  afterAll(() => vi.unstubAllGlobals());
  afterEach(() => {
    setCanonical(null);
    document.body.innerHTML = '';
    vi.useRealTimers();
  });

  it('matches the snapshot canonical against the current path', () => {
    setCanonical('https://chinastorebdb.com/product/rack');
    expect(snapshotMatchesPath(document, '/product/rack')).toBe(true);
    expect(snapshotMatchesPath(document, '/product/rack/')).toBe(true);
    expect(snapshotMatchesPath(document, '/product/other')).toBe(false);
    setCanonical('https://chinastorebdb.com/');
    expect(snapshotMatchesPath(document, '/')).toBe(true);
    expect(snapshotMatchesPath(document, '/admin')).toBe(false);
  });

  it('awaits nothing for an empty root', async () => {
    const root = document.createElement('div');
    const preloadRoute = vi.fn();
    await prepareSnapshotHandoff({ root, path: '/product/x', preloadRoute });
    expect(preloadRoute).not.toHaveBeenCalled();
  });

  it('waits for the route chunk and the priority image, bounded by budgets', async () => {
    vi.useFakeTimers();
    setCanonical('https://chinastorebdb.com/product/rack');
    const root = document.createElement('div');
    root.innerHTML = '<main><img fetchpriority="high" src="x.webp"></main>';
    document.body.append(root);
    let resolved = false;
    const done = prepareSnapshotHandoff({
      root,
      path: '/product/rack',
      preloadRoute: () => new Promise(() => {}),
      imageBudgetMs: 100,
      routeBudgetMs: 200,
    }).then(() => { resolved = true; });
    await vi.advanceTimersByTimeAsync(150);
    expect(resolved).toBe(false);
    await vi.advanceTimersByTimeAsync(60);
    await done;
    expect(resolved).toBe(true);
  });

  it('does not wait for a homepage snapshot served on another path', async () => {
    vi.useFakeTimers();
    setCanonical('https://chinastorebdb.com/');
    const root = document.createElement('div');
    root.innerHTML = '<img fetchpriority="high" src="banner.jpg">';
    let resolved = false;
    const done = prepareSnapshotHandoff({ root, path: '/admin/orders', imageBudgetMs: 10_000 })
      .then(() => { resolved = true; });
    await vi.advanceTimersByTimeAsync(0);
    await done;
    expect(resolved).toBe(true);
  });

  it('renders a preloaded route synchronously on the first commit', async () => {
    const Route = lazyRoute(async () => ({ default: () => <h1>Product</h1> }));
    await Route.preload();
    const container = document.createElement('div');
    container.innerHTML = '<h1>Snapshot</h1>';
    const root = createRoot(container);
    await act(async () => {
      root.render(<Route />);
    });
    expect(container.textContent).toBe('Product');
    await act(async () => root.unmount());
  });

  it('still lazy-loads a route that was not preloaded', async () => {
    let release!: () => void;
    const gate = new Promise<void>((r) => { release = r; });
    const Route = lazyRoute(async () => { await gate; return { default: () => <p>Late</p> }; });
    const { Suspense } = await import('react');
    const container = document.createElement('div');
    const root = createRoot(container);
    await act(async () => {
      root.render(<Suspense fallback={<span>wait</span>}><Route /></Suspense>);
    });
    expect(container.textContent).toBe('wait');
    await act(async () => { release(); await gate; });
    expect(container.textContent).toBe('Late');
    await act(async () => root.unmount());
  });
});
