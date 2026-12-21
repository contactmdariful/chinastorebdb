import { createElement, lazy, useState, type ComponentType } from 'react';

type Module<P> = { default: ComponentType<P> };

export type PreloadableRoute<P = object> = ComponentType<P> & {
  /** Start (or reuse) the chunk download. Resolves once render will be synchronous. */
  preload: () => Promise<unknown>;
};

const RELOAD_KEY = 'chunk-reload-at';

/**
 * React.lazy that can be warmed before the first render.
 *
 * Prerendered pages are swapped for the client tree on React's first commit.
 * A plain lazy route suspends on that commit, so the route fallback (null)
 * replaces the SEO snapshot and the page's largest image is painted a second
 * time only after the chunk arrives. On mobile Lighthouse that pushed LCP of
 * product pages past 7 s. `preload()` lets the boot code fetch the current
 * route's chunk first; once it has resolved, the route renders synchronously.
 *
 * Failure handling matches the previous helper: one retry after 1.5 s, then a
 * single reload (at most every 30 s) so a new deploy's chunks load.
 */
export function lazyRoute<P extends object>(factory: () => Promise<Module<P>>): PreloadableRoute<P> {
  let loaded: ComponentType<P> | null = null;
  let pending: Promise<Module<P>> | null = null;

  const load = (): Promise<Module<P>> => {
    if (!pending) {
      pending = factory()
        .catch(() => new Promise<Module<P>>((resolve, reject) => {
          setTimeout(() => {
            factory().then(resolve).catch((error) => {
              const last = Number(sessionStorage.getItem(RELOAD_KEY) || 0);
              if (Date.now() - last > 30000) {
                sessionStorage.setItem(RELOAD_KEY, String(Date.now()));
                window.location.reload();
                return;
              }
              reject(error);
            });
          }, 1500);
        }))
        .then((module) => {
          loaded = module.default;
          return module;
        })
        .catch((error) => {
          pending = null; // allow a later navigation to try again
          throw error;
        });
    }
    return pending;
  };

  const Lazy = lazy(load);

  function Route(props: P) {
    // Decide once per mount: switching element type later would remount the page.
    const [Direct] = useState<ComponentType<P> | null>(() => loaded);
    return Direct ? createElement(Direct, props) : createElement(Lazy as unknown as ComponentType<P>, props);
  }

  return Object.assign(Route, { preload: () => load().catch(() => undefined) });
}
