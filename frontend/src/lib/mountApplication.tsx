import { createRoot } from 'react-dom/client';
import type { ReactNode } from 'react';

/**
 * Prerender captures an already-mounted browser DOM, not React SSR markup.
 * Effects, local storage, responsive widgets and carousels can differ on boot.
 * Keep that snapshot visible until React's first commit, but never hydrate it.
 * The HTML and SEO head remain available to crawlers before JavaScript runs.
 */
export function mountApplication(container: HTMLElement, application: ReactNode) {
  const root = createRoot(container);
  root.render(application);
  return root;
}