/** Only a committed checkout result may wake the durable, consent-gated outbox.
 * The RPC has already queued order_<id> with database totals; never reconstruct
 * a payload from the request or create a second event here.
 */
export function retainOrderPlacedDispatch(
  result: Record<string, unknown> | null,
  wake: () => Promise<void>,
  retain?: (task: Promise<void>) => void,
  log: () => void = () => console.error('OrderPlaced wakeup failed (sanitized)'),
): void {
  if (result?.success !== true || typeof result.orderId !== 'string' ||
      result.orderPlacedEventId !== `order_${result.orderId}`) return;
  const task = Promise.resolve().then(() => wake()).catch(() => { try { log(); } catch { /* optional logging */ } });
  // Never await tracking in checkout, including runtimes without waitUntil.
  // The durable enqueue/scheduler remains the fallback if this runtime exits.
  try { retain?.(task); } catch { try { log(); } catch { /* optional logging */ } }
}

export async function wakeOrderPlacedWorker(
  url: string, serviceKey: string, fetcher: typeof fetch = fetch,
): Promise<void> {
  const controller = new AbortController();
  const timeout = setTimeout(() => controller.abort(), 10_000);
  try {
    const response = await fetcher(`${url}/rest/v1/rpc/wake_meta_worker`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', apikey: serviceKey, Authorization: `Bearer ${serviceKey}` },
      body: '{}', signal: controller.signal,
    });
    if (!response.ok) throw new Error('meta_wakeup_failed');
  } finally { clearTimeout(timeout); }
}