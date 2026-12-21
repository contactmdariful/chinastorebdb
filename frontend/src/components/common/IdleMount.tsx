import { ReactNode, useEffect, useState } from 'react';

interface IdleMountProps {
  children: ReactNode;
  /** Fallback timeout (ms) if requestIdleCallback is unavailable. */
  timeout?: number;
}

/**
 * Delays mounting non-critical UI (floating buttons, tracking widgets) until
 * the browser is idle. Reduces JS execution and paint work during initial
 * load, improving TBT/INP.
 */
const IdleMount = ({ children, timeout = 1500 }: IdleMountProps) => {
  const [ready, setReady] = useState(false);

  useEffect(() => {
    if (typeof window === 'undefined') return;
    const w = window as any;
    let id: number | undefined;
    let handle: any;
    if ('requestIdleCallback' in w) {
      handle = w.requestIdleCallback(() => setReady(true), { timeout });
    } else {
      id = window.setTimeout(() => setReady(true), timeout);
    }
    return () => {
      if (handle !== undefined && 'cancelIdleCallback' in w) w.cancelIdleCallback(handle);
      if (id !== undefined) window.clearTimeout(id);
    };
  }, [timeout]);

  if (!ready) return null;
  return <>{children}</>;
};

export default IdleMount;
