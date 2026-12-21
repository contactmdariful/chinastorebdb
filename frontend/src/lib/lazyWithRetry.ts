import { ComponentType, lazy, LazyExoticComponent } from 'react';

/**
 * React.lazy with retry.
 *
 * A dynamic import can fail for reasons unrelated to the code itself: a flaky
 * connection, or a stale chunk URL after a new deploy. When the promise
 * rejects, React re-throws inside render and — with no error boundary above —
 * the whole tree unmounts, leaving a blank screen.
 *
 * This wrapper retries the import a couple of times, and if it
 * still fails, resolves to a no-op component so the rest of the page keeps
 * working instead of going blank.
 */
export function lazyWithRetry<T extends ComponentType<any>>(
  factory: () => Promise<{ default: T }>,
  { retries = 2, delayMs = 350 }: { retries?: number; delayMs?: number } = {},
): LazyExoticComponent<T> {
  return lazy(async () => {
    let lastError: unknown;

    for (let attempt = 0; attempt <= retries; attempt++) {
      try {
        return await factory();
      } catch (error) {
        lastError = error;
        if (attempt < retries) {
          await new Promise((resolve) => setTimeout(resolve, delayMs * (attempt + 1)));
        }
      }
    }

    console.error('[lazyWithRetry] chunk failed to load after retries', lastError);
    return { default: (() => null) as unknown as T };
  });
}
