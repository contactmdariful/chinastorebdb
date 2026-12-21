type Phase = 'request_started' | 'retry_started' | 'acknowledged' | 'rejected' | 'outcome_unknown' | 'left_during_submit';
export function checkoutRequestEvent(phase: Phase, elapsedMs = 0) {
  try {
    window.__lovableEvents?.track?.('project.checkout_request', { phase, elapsed_ms: Math.round(elapsedMs) });
  } catch { /* diagnostics must never interfere with checkout */ }
}

export function guardPendingCheckout(startedAt: number) {
  const beforeUnload = (event: BeforeUnloadEvent) => { event.preventDefault(); event.returnValue = ''; };
  const pageHide = () => checkoutRequestEvent('left_during_submit', performance.now() - startedAt);
  window.addEventListener('beforeunload', beforeUnload);
  window.addEventListener('pagehide', pageHide);
  return () => {
    window.removeEventListener('beforeunload', beforeUnload);
    window.removeEventListener('pagehide', pageHide);
  };
}