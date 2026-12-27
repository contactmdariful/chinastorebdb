import { useEffect, useRef } from 'react';

/**
 * While `active`, a click on any link that would leave the page (and closing the tab) is held back: `onBlocked` gets a
 * function that goes on to the place the person wanted. The app uses a plain browser router, so links are caught here.
 */
export function useLeaveGuard(active: boolean, onBlocked: (proceed: () => void) => void, navigate: (to: string) => void) {
  const blocked = useRef(onBlocked);
  blocked.current = onBlocked;
  const go = useRef(navigate);
  go.current = navigate;
  useEffect(() => {
    if (!active) return;
    const onClick = (e: MouseEvent) => {
      if (e.defaultPrevented || e.button !== 0 || e.metaKey || e.ctrlKey || e.shiftKey || e.altKey) return;
      const a = (e.target as Element | null)?.closest?.('a[href]') as HTMLAnchorElement | null;
      if (!a || (a.target && a.target !== '_self') || a.hasAttribute('download')) return;
      const url = new URL(a.href, window.location.href);
      if (url.origin !== window.location.origin) return;
      const to = url.pathname + url.search + url.hash;
      if (to === window.location.pathname + window.location.search + window.location.hash) return;
      e.preventDefault();
      e.stopPropagation();
      blocked.current(() => go.current(to));
    };
    const onUnload = (e: BeforeUnloadEvent) => { e.preventDefault(); e.returnValue = ''; };
    document.addEventListener('click', onClick, true);
    window.addEventListener('beforeunload', onUnload);
    return () => { document.removeEventListener('click', onClick, true); window.removeEventListener('beforeunload', onUnload); };
  }, [active]);
}
