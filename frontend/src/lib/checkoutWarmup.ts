import { BACKEND_PUBLIC_KEY, BACKEND_URL } from '@/integrations/supabase/backend';

// Prepares the order path while the customer is still filling the form, so the
// "অর্ডার কনফার্ম করুন" tap only waits for the order itself:
// - downloads the order-success page ahead of time (no extra wait after success)
// - wakes the order server and its browser permission check (CORS preflight)
// Never sends customer data and never creates anything.
const WARM_INTERVAL_MS = 4 * 60_000;
let warmedAt = 0;

export const warmCheckout = () => {
  if (typeof window === 'undefined') return;
  const now = Date.now();
  if (now - warmedAt < WARM_INTERVAL_MS) return;
  warmedAt = now;

  import('@/pages/OrderSuccess').catch(() => {});

  const base = BACKEND_URL;
  const key = BACKEND_PUBLIC_KEY;
  // Same headers as the real order request, so the browser's cached permission
  // check also covers the real submission.
  fetch(`${base}/functions/v1/place-order`, {
    method: 'OPTIONS',
    headers: {
      apikey: key,
      authorization: `Bearer ${key}`,
      'x-client-info': 'zabely-warmup',
      'content-type': 'application/json',
    },
  }).catch(() => {});
};
