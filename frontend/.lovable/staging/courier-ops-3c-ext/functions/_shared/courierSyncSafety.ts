// Offline/testable edge request flow. Not imported by existing entrypoints.
// Verifiers must validate credentials and authorization SERVER-SIDE; never accept client role claims.
// persistObservation must atomically fence generation in the DB before eventual activation.
export const SYNC_BATCH_LIMIT = 5;
export const SYNC_BODY_LIMIT = 4096;
const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
export interface SyncGate { enabled: boolean; generation: string }
export interface SyncPrincipal { accountId: string; userId: string; canSyncOrders: boolean }
export interface InternalSyncPrincipal { accountId: string }
export interface SyncSafetyAdapters {
  verifyInternal(request: Request): Promise<InternalSyncPrincipal | null>;
  verifyStaffBearer(token: string): Promise<SyncPrincipal | null>;
  readGate(accountId: string): Promise<SyncGate | null>;
  claimOrders(input: { accountId: string; generation: string; orderIds: string[] | null; limit: number; signal: AbortSignal }): Promise<string[]>;
  lookupOrder(input: { accountId: string; orderId: string; signal: AbortSignal }): Promise<unknown>;
  persistObservation(input: { accountId: string; orderId: string; observation: unknown; generation: string; signal: AbortSignal }): Promise<{ recorded: boolean }>;
}
class SafetyError extends Error {
  constructor(public code: string, public status: number) { super(code); }
}
const response = (status: number, body: Record<string, unknown>) => new Response(JSON.stringify(body), {
  status, headers: { 'Content-Type': 'application/json', 'Cache-Control': 'no-store' },
});
function validGate(gate: SyncGate | null): gate is SyncGate {
  return gate?.enabled === true && typeof gate.generation === 'string' && gate.generation.trim().length > 0;
}
async function readBody(req: Request, signal: AbortSignal): Promise<{ payload: Record<string, unknown>; rawBody: ArrayBuffer | null }> {
  const declared = req.headers.get('content-length');
  if (declared !== null && (!/^\d+$/.test(declared) || Number(declared) > SYNC_BODY_LIMIT)) {
    throw new SafetyError('body_limit', 413);
  }
  if (!req.body) return { payload: {}, rawBody: null };
  if (!req.headers.get('content-type')?.toLowerCase().startsWith('application/json')) throw new SafetyError('json_required', 415);
  const reader = req.body.getReader();
  const cancel = () => { void reader.cancel().catch(() => undefined); };
  signal.addEventListener('abort', cancel, { once: true });
  const chunks: Uint8Array[] = [];
  let size = 0;
  try {
    while (true) {
      const { value, done } = await reader.read();
      if (done) break;
      size += value.byteLength;
      if (size > SYNC_BODY_LIMIT) { await reader.cancel(); throw new SafetyError('body_limit', 413); }
      chunks.push(value);
    }
  } finally { signal.removeEventListener('abort', cancel); reader.releaseLock(); }
  if (signal.aborted) throw new SafetyError('sync_timeout', 504);
  if (size === 0) return { payload: {}, rawBody: null };
  const rawBody = new ArrayBuffer(size);
  const bytes = new Uint8Array(rawBody); let offset = 0;
  for (const chunk of chunks) { bytes.set(chunk, offset); offset += chunk.byteLength; }
  try {
    const parsed: unknown = JSON.parse(new TextDecoder('utf-8', { fatal: true }).decode(bytes));
    if (parsed === null || typeof parsed !== 'object' || Array.isArray(parsed)) throw new Error();
    return { payload: parsed as Record<string, unknown>, rawBody };
  } catch { throw new SafetyError('invalid_json', 400); }
}
function scopedIds(body: Record<string, unknown>, internal: boolean): string[] | null {
  if (Object.keys(body).some(k => k !== 'order_ids')) throw new SafetyError('unexpected_fields', 400);
  if (body.order_ids === undefined && internal) return null;
  if (!Array.isArray(body.order_ids) || body.order_ids.length === 0 || body.order_ids.length > SYNC_BATCH_LIMIT) throw new SafetyError('invalid_order_scope', 400);
  if (body.order_ids.some(id => typeof id !== 'string' || !UUID.test(id))) throw new SafetyError('invalid_order_scope', 400);
  const ids = (body.order_ids as string[]).map(id => id.toLowerCase());
  if (new Set(ids).size !== ids.length) throw new SafetyError('duplicate_order_scope', 400);
  return ids;
}

export function createCourierSyncSafetyHandler(adapters: SyncSafetyAdapters, timeoutMs = 20000) {
  return async (req: Request): Promise<Response> => {
    if (req.method === 'OPTIONS') return new Response(null, { status: 204 });
    if (req.method !== 'POST' && req.method !== 'GET') return response(405, { error: 'method_not_allowed' });
    const controller = new AbortController();
    const run = async (): Promise<Response> => {
      // Bound the original stream BEFORE creating any verifier copy. Request.clone() tees its
      // body; cancellation of an oversized branch can hang while its verifier sibling is unread.
      // Preserve the exact bounded bytes for future signature verification, not reserialized JSON.
      const { payload, rawBody } = await readBody(req, controller.signal);
      if (controller.signal.aborted) throw new SafetyError('sync_timeout', 504);
      const verifierRequest = new Request(req.url, { method: req.method, headers: req.headers, body: rawBody });
      const internal = await adapters.verifyInternal(verifierRequest);
      let accountId: string;
      if (internal) {
        accountId = internal.accountId;
      } else {
        if (req.method !== 'POST') throw new SafetyError('sign_in_required', 401);
        const bearer = /^Bearer ([^\s]+)$/i.exec(req.headers.get('authorization') ?? '')?.[1];
        if (!bearer) throw new SafetyError('sign_in_required', 401);
        const staff = await adapters.verifyStaffBearer(bearer);
        if (!staff) throw new SafetyError('sign_in_required', 401);
        if (staff.canSyncOrders !== true || !staff.userId) throw new SafetyError('staff_permission_required', 403);
        accountId = staff.accountId;
      }
      if (!accountId?.trim()) throw new SafetyError('caller_scope_unavailable', 403);
      const initial = await adapters.readGate(accountId);
      if (!validGate(initial)) throw new SafetyError('sync_disabled', 503);
      // Keep an immutable primitive snapshot even if an adapter reuses a mutable cached object.
      const generation = initial.generation;
      const ids = scopedIds(payload, internal !== null);
      const checkpoint = async () => {
        if (controller.signal.aborted) throw new SafetyError('sync_timeout', 504);
        const gate = await adapters.readGate(accountId);
        if (!validGate(gate) || gate.generation !== generation) throw new SafetyError('sync_stopped', 409);
        if (controller.signal.aborted) throw new SafetyError('sync_timeout', 504);
      };
      await checkpoint();
      const claimed = await adapters.claimOrders({ accountId, generation, orderIds: ids === null ? null : [...ids], limit: SYNC_BATCH_LIMIT, signal: controller.signal });
      const orders = [...claimed];
      // The server loader cannot silently expand a staff's approved scope.
      if (orders.length > SYNC_BATCH_LIMIT || new Set(orders).size !== orders.length || orders.some(id => typeof id !== 'string' || !UUID.test(id) || (ids !== null && !ids.includes(id.toLowerCase())))) throw new SafetyError('claimed_scope_mismatch', 409);
      let checked = 0; let recorded = 0;
      for (const orderId of orders) {
        await checkpoint();
        const observation = await adapters.lookupOrder({ accountId, orderId, signal: controller.signal });
        checked++;
        await checkpoint();
        const saved = await adapters.persistObservation({ accountId, orderId, observation, generation, signal: controller.signal });
        if (!saved.recorded) throw new SafetyError('observation_not_recorded', 409);
        recorded++;
      }
      await checkpoint();
      return response(200, { success: true, checked, recorded });
    };
    let timer: ReturnType<typeof setTimeout> | undefined;
    try {
      const deadline = new Promise<Response>((_, reject) => {
        timer = setTimeout(() => { controller.abort(); reject(new SafetyError('sync_timeout', 504)); }, Math.max(1, timeoutMs));
      });
      return await Promise.race([run(), deadline]);
    } catch (error) {
      controller.abort();
      // Do not return verifier/provider tokens, exception messages or observation payloads.
      return error instanceof SafetyError ? response(error.status, { error: error.code, reconcile_before_retry: true }) : response(503, { error: 'sync_unavailable', reconcile_before_retry: true });
    } finally { if (timer !== undefined) clearTimeout(timer); }
  };
}