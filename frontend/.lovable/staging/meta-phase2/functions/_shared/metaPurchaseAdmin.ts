const UUID = /^[a-f0-9]{8}-[a-f0-9]{4}-[a-f0-9]{4}-[a-f0-9]{4}-[a-f0-9]{12}$/i;
export interface PurchaseAdminStore {
  authenticate(req: Request): Promise<boolean>;
  configured(): Promise<boolean>;
  states(ids: string[]): Promise<unknown>;
  retry(id: string): Promise<{ accepted: boolean; reason?: string; event_id?: string }>;
}
export function purchaseAdminHandler(store: PurchaseAdminStore, cors: Record<string, string>) {
  const json = (body: unknown, status = 200) => new Response(JSON.stringify(body), { status, headers: { ...cors, 'Content-Type': 'application/json' } });
  return async (req: Request) => {
    if (req.method === 'OPTIONS') return new Response('ok', { headers: cors });
    if (req.method !== 'POST') return json({ error: 'method_rejected' }, 405);
    try {
      if (!await store.authenticate(req)) return json({ error: 'unauthorized' }, 403);
      const raw = await req.text();
      if (raw.length > 4000) return json({ error: 'payload_too_large' }, 413);
      const b = JSON.parse(raw);
      if (b.action === 'status' && Array.isArray(b.order_ids) && b.order_ids.length > 0 && b.order_ids.length <= 50 && b.order_ids.every((id: unknown) => typeof id === 'string' && UUID.test(id))) {
        return json({ configured: await store.configured(), events: await store.states([...new Set<string>(b.order_ids)]) });
      }
      if (b.action === 'retry' && typeof b.order_id === 'string' && UUID.test(b.order_id)) {
        if (!await store.configured()) return json({ accepted: false, reason: 'configuration' }, 409);
        const result = await store.retry(b.order_id);
        return json(result, result.accepted ? 200 : 409);
      }
      return json({ error: 'invalid_request' }, 400);
    } catch { return json({ error: 'purchase_status_or_permission_unavailable' }, 503); }
  };
}