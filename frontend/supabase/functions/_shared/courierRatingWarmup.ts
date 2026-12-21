// Fetch the customer's courier rating right after a new order so the admin list shows it at once.
// Without this the fraud_check_cache row was only created when an admin opened the order or pressed
// refresh, so every new order first displayed "Rating unavailable".
// check-courier-history uses its own 24 h cache, so repeat customers cost no extra provider call.
// Never throws, never delays or changes the order response.
export async function warmCourierRating(
  result: Record<string, unknown> | null,
  phone: string,
  url: string,
  anonKey: string,
  fetcher: typeof fetch = fetch,
): Promise<void> {
  if (result?.success !== true || result.idempotent !== false) return;
  if (typeof phone !== 'string' || phone.replace(/\D/g, '').length < 10) return;
  try {
    const response = await fetcher(`${url}/functions/v1/check-courier-history`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', apikey: anonKey, Authorization: `Bearer ${anonKey}` },
      body: JSON.stringify({ phone }),
      signal: typeof AbortSignal.timeout === 'function' ? AbortSignal.timeout(30_000) : undefined,
    });
    await response.body?.cancel();
  } catch {
    console.error('COURIER_RATING_WARMUP_E01');
  }
}
