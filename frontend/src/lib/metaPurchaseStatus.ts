export type PurchaseStateName = 'not_configured' | 'ineligible' | 'consent_unavailable' | 'queued' | 'sending' | 'sent' | 'retry_pending' | 'failed' | 'delivery_uncertain' | 'not_confirmed';
export interface PurchaseState {
  order_id: string; state: PurchaseStateName; reason?: string | null; event_id?: string | null;
  attempts: number; can_retry: boolean; last_attempt_at?: string | null; acknowledged_at?: string | null; next_attempt_at?: string | null;
}
export const PURCHASE_LABEL: Record<PurchaseStateName, string> = {
  not_configured: 'Not configured', ineligible: 'Ineligible', consent_unavailable: 'Consent unavailable', queued: 'Queued',
  sending: 'Sending', sent: 'Sent', retry_pending: 'Retry pending', failed: 'Failed', delivery_uncertain: 'Delivery uncertain', not_confirmed: 'Awaiting confirmation',
};
const REASON: Record<string, string> = {
  integration_not_activated: 'Meta integration has not been activated.', configuration: 'Meta connection, Pixel or Test Events configuration is missing.',
  historical_not_authorized: 'This earlier order is excluded; historical sending is not authorized.', not_website_origin: 'Website origin has not been verified.',
  consent_unavailable: 'Required advertising permission is unavailable or was withdrawn.', consent_or_matching_context: 'Required consent or customer context is unavailable.',
  awaiting_genuine_confirmation: 'Waiting for a genuine order confirmation.', order_no_longer_eligible: 'This order is no longer eligible.',
  ineligible_or_expired: 'The original event is ineligible or outside the retry window.', invalid_request: 'Meta rejected the event details; automatic retry cannot repair them.',
  network: 'Delivery could not be verified. Any retry keeps the original event ID.', delivery_uncertain: 'Provider receipt is unverified.',
  rate_limited: 'Meta requested a pause; retries respect the waiting period.', auth_or_permission: 'Meta connection or event-posting permission needs attention.',
  transient: 'Meta temporarily failed to accept the event.', not_received: 'Meta did not acknowledge receipt.', not_retryable_or_backoff: 'The event is not retryable now or its waiting period has not ended.',
  no_original_event: 'No original Purchase event exists. Retry cannot create one.', pre_send_consent_changed: 'Consent changed before sending.',
};
export function purchaseReason(reason?: string | null) { return reason ? REASON[reason] || 'Sending is blocked by the server eligibility checks.' : ''; }

/** Each signed-in account gets bounded sequential reads; no private persistent cache. */
export function createPurchaseBatcher(fetcher: (userId: string, ids: string[]) => Promise<PurchaseState[]>) {
  type Waiter = { id: string; resolve: (s: PurchaseState) => void; reject: (error: unknown) => void };
  const queues = new Map<string, Waiter[]>();
  const running = new Set<string>();
  async function drain(userId: string) {
    if (running.has(userId)) return;
    running.add(userId);
    try {
      while (queues.get(userId)?.length) {
        const all = queues.get(userId) || [];
        const ids = [...new Set(all.map(w => w.id))].slice(0, 50);
        const batch = all.filter(w => ids.includes(w.id));
        queues.set(userId, all.filter(w => !ids.includes(w.id)));
        try {
          const result = await fetcher(userId, ids);
          for (const w of batch) {
            const state = result.find(s => s.order_id === w.id);
            if (state) w.resolve(state); else w.reject(new Error('Purchase status unavailable for this order.'));
          }
        } catch (error) { for (const w of batch) w.reject(error); }
      }
    } finally { queues.delete(userId); running.delete(userId); }
  }
  return (userId: string, id: string) => new Promise<PurchaseState>((resolve, reject) => {
    queues.set(userId, [...queues.get(userId) || [], { id, resolve, reject }]);
    setTimeout(() => { void drain(userId); }, 0);
  });
}