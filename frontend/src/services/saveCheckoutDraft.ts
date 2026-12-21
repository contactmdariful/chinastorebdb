import { BACKEND_PUBLIC_KEY, BACKEND_URL } from '@/integrations/supabase/backend';
import { supabase } from '@/integrations/supabase/client';
import { checkoutMetaContext } from '@/lib/metaConsent';
// Only consented context is supplied; the live handler ignores it until the coordinated Meta release.
/** The landing page (/lp/<slug>) the visitor is on, so the incomplete order shows where it came from. */
const landingSlug = () => { try { return window.location.pathname.match(/^\/lp\/([a-z0-9][a-z0-9-]*)\/?$/)?.[1] || null; } catch { return null; } };

export async function saveAbandonedCheckout(body: Record<string, unknown>, options?: { keepalive?: boolean }) {
  const slug = body.action === 'capture' ? landingSlug() : null;
  if (slug) body = { ...body, landing_slug: slug };
  const transport = async (payload: Record<string, unknown>) => {
    // Start synchronously on page hide; no auth/session refresh or metadata await.
    // Draft capability + device are validated by the handler; no tracking event is emitted.
    try {
      const response = await fetch(`${BACKEND_URL}/functions/v1/abandoned-checkout`, {
        method: 'POST', keepalive: true,
        headers: { 'Content-Type': 'application/json', apikey: BACKEND_PUBLIC_KEY },
        body: JSON.stringify(payload),
      });
      return { data: await response.json(), error: response.ok ? null : new Error('DRAFT_SAVE_FAILED') };
    } catch {
      return { data: null, error: new Error('DRAFT_SAVE_FAILED') };
    }
  };
  if (options?.keepalive) return transport(body);
  const meta = await checkoutMetaContext().catch(() => null);
  if (body.action === 'capture' || body.action === 'convert') return transport({ ...body, meta_context: meta });
  return supabase.functions.invoke('abandoned-checkout', { body: { ...body, meta_context: meta } });
}