import { useEffect, useRef } from 'react';
import { DraftCaptureQueue, draftPayload, DRAFT_DEBOUNCE_MS, type DraftSnapshot } from '@/lib/checkoutDraftCapture';
import { saveAbandonedCheckout } from '@/services/saveCheckoutDraft';
import { getDeviceId } from '@/lib/deviceId';
import { checkoutMetaContextSnapshot } from '@/lib/metaConsent';

// Staff often recover incomplete checkouts by phone. Keep the visitor's ad click
// (fbp/fbc/fbclid) with the draft so that recovered Purchase can be attributed.
// Same consent gate as the real order; contact fields are never included here.
function draftMetaContext() {
  try {
    const context = checkoutMetaContextSnapshot();
    if (!context) return null;
    const { capability: _capability, matching_fields: _matching, ...ids } = context as Record<string, unknown>;
    return ids;
  } catch { return null; }
}

export function useCheckoutDraftCapture(snapshot: DraftSnapshot, active: boolean, submitting: boolean) {
  const state = useRef({ snapshot, active, submitting });
  state.current = { snapshot, active, submitting };
  const session = useRef<{ phone: string; id: string; queue: DraftCaptureQueue } | null>(null);
  const wasActive = useRef(false);
  const getSession = () => {
    const payload = draftPayload(state.current.snapshot, 'pending', getDeviceId());
    if (!payload) return null;
    if (!session.current || session.current.phone !== payload.phone) {
      session.current = { phone: payload.phone, id: crypto.randomUUID(),
        queue: new DraftCaptureQueue((body, keepalive) => saveAbandonedCheckout(body, { keepalive })) };
    }
    return session.current;
  };
  const flush = (keepalive = false) => {
    if (state.current.submitting) return;
    const current = getSession();
    if (!current) return;
    const body = draftPayload(state.current.snapshot, current.id, getDeviceId(), draftMetaContext());
    if (body) void current.queue.save(body, keepalive);
  };
  const flushRef = useRef(flush);
  flushRef.current = flush;

  const signature = JSON.stringify(snapshot);
  useEffect(() => {
    if (active && !submitting) {
      const timer = setTimeout(() => flushRef.current(), DRAFT_DEBOUNCE_MS);
      // One bounded retry also catches transient errors without continuous polling.
      const retry = setTimeout(() => flushRef.current(), 5000);
      return () => { clearTimeout(timer); clearTimeout(retry); };
    }
  }, [signature, active, submitting]);
  useEffect(() => {
    if (wasActive.current && !active) flushRef.current(true);
    wasActive.current = active;
  }, [active]);
  useEffect(() => {
    const hide = () => { if (state.current.active) flushRef.current(true); };
    const visibility = () => { if (document.visibilityState === 'hidden') hide(); };
    window.addEventListener('pagehide', hide);
    document.addEventListener('visibilitychange', visibility);
    return () => {
      hide();
      window.removeEventListener('pagehide', hide);
      document.removeEventListener('visibilitychange', visibility);
    };
  }, []);

  return {
    flush: () => flushRef.current(true),
    converted: (orderId: string) => {
      const current = session.current;
      if (current) void current.queue.convert(current.id, getDeviceId(), orderId);
      session.current = null;
    },
  };
}