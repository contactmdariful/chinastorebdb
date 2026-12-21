import { type Provider, type CostObservation, validMoney } from '../ledger';
import type { ActualChargeEvidence } from '../finance';

export interface Binding { parcelId: string; orderId: string; accountId: string; provider: Provider; consignmentId: string }
export interface VerifiedContract {
  id: string; evidenceReference: string; accountId: string; provider: Provider; channel: 'api' | 'webhook';
  /** Set only after provider documentation AND sanitized account readback review. */
  reviewed: boolean; eventTimeField: string; consignmentField: string;
  totalField: string | null; componentFields: Partial<Record<'delivery'|'codFee'|'tax'|'returnCharge'|'other', string>>;
  componentsComplete: boolean;
}
/** No charge contract is verified for any provider in this project's reviewed public examples. */
export const PRODUCTION_CHARGE_CONTRACTS: readonly VerifiedContract[] = [];
const record = (v: unknown): Record<string, unknown> | null => v !== null && typeof v === 'object' && !Array.isArray(v) ? v as Record<string, unknown> : null;
const amount = (v: unknown): number | null => {
  if (typeof v === 'string' && /^\d{1,8}(\.\d{1,2})?$/.test(v)) v = Number(v);
  return validMoney(v) && Math.abs(v * 100 - Math.round(v * 100)) < 0.000001 ? v : null;
};
/** Exact reviewed fields only: no scanning texts, payout allocation, pending-status guesses or raw body persistence. */
export function parseCharge(body: unknown, binding: Binding, contract: VerifiedContract | null, eventKey: string): CostObservation | null {
  const data = record(body);
  if (!data || !contract?.reviewed || contract.provider !== binding.provider || contract.accountId !== binding.accountId || !contract.id || !contract.evidenceReference) return null;
  if (String(data[contract.consignmentField] ?? '') !== binding.consignmentId) return null;
  const time = data[contract.eventTimeField];
  if (typeof time !== 'string' || !/(Z|[+-]\d\d:\d\d)$/.test(time) || !Number.isFinite(Date.parse(time))) return null;
  const charge: ActualChargeEvidence = {
    source: contract.channel, reference: contract.evidenceReference, verifiedAt: time,
    totalDeduction: null, delivery: null, codFee: null, returnCharge: null, tax: null, other: null,
    componentsComplete: contract.componentsComplete,
  };
  if (contract.totalField && Object.prototype.hasOwnProperty.call(data, contract.totalField)) {
    const total = amount(data[contract.totalField]);
    if (total === null) return null;
    charge.totalDeduction = total;
  }
  let supplied = charge.totalDeduction !== null;
  for (const key of ['delivery','codFee','tax','returnCharge','other'] as const) {
    const field = contract.componentFields[key];
    if (field && Object.prototype.hasOwnProperty.call(data, field)) {
      const value = amount(data[field]);
      if (value === null) return null;
      charge[key] = value; supplied = true;
    }
  }
  if (!supplied) return null;
  return { parcelId: binding.parcelId, eventKey, eventAt: time, source: contract.channel, evidenceReference: contract.evidenceReference, charge };
}
export interface IngestionPorts {
  /** Trusted server adapter: verified caller/account, never browser-supplied role. */
  authorize(request: Request): Promise<{ accountId: string; generation: number } | null>;
  enabled(accountId: string, generation: number): Promise<boolean>;
  binding(accountId: string, consignmentId: string): Promise<Binding | null>;
  contract(binding: Binding): Promise<VerifiedContract | null>;
  save(binding: Binding, observation: CostObservation, generation: number): Promise<string>;
}
export function webhookHandler(ports: IngestionPorts) {
  return async (req: Request) => {
    const response = (status: number, result: string) => new Response(JSON.stringify({ result }), { status, headers: { 'Content-Type': 'application/json' } });
    if (req.method !== 'POST') return response(405, 'method');
    try {
      const auth = await ports.authorize(req);
      if (!auth) return response(401, 'unauthorized');
      if (!await ports.enabled(auth.accountId, auth.generation)) return response(409, 'disabled');
      // Stream-bounded body (not trusting Content-Length).
      const reader = req.body?.getReader(); if (!reader) return response(400, 'body');
      let bytes = 0; const chunks: Uint8Array[] = [];
      while (true) { const part = await reader.read(); if (part.done) break; bytes += part.value.length;
        if (bytes > 32768) { void reader.cancel(); return response(413, 'body_limit'); } chunks.push(part.value); }
      const joined = new Uint8Array(bytes); let offset = 0; for (const chunk of chunks) { joined.set(chunk, offset); offset += chunk.length; }
      let data: Record<string, unknown> | null;
      try { data = record(JSON.parse(new TextDecoder().decode(joined))); } catch { return response(400, 'json'); }
      const cid = data?.consignment_id;
      if ((typeof cid !== 'string' && typeof cid !== 'number') || !/^[a-zA-Z0-9_-]{1,100}$/.test(String(cid))) return response(400, 'binding');
      const bound = await ports.binding(auth.accountId, String(cid));
      if (!bound || bound.accountId !== auth.accountId || bound.consignmentId !== String(cid) || data?.invoice !== bound.orderId) return response(404, 'binding');
      const contract = await ports.contract(bound);
      // Deterministic SHA-256 fingerprint never logs/persists raw customer payload.
      const digest = await crypto.subtle.digest('SHA-256', joined);
      const key = Array.from(new Uint8Array(digest), b => b.toString(16).padStart(2,'0')).join('');
      const observation = parseCharge(data, bound, contract, key);
      if (!observation) return response(202, 'no_verified_charge');
      const result = await ports.save(bound, observation, auth.generation);
      return response(['applied','duplicate','stale','conflict','incomplete'].includes(result) ? 200 : 409, result);
    } catch { return response(503, 'finance_unavailable'); }
  };
}
export interface SyncPorts {
  enabled(): Promise<boolean>;
  claim(limit: number): Promise<(Binding & { generation: number; lease: string })[]>;
  /** Share existing status response/request budget; MUST NOT create a second provider request. */
  response(binding: Binding, signal: AbortSignal): Promise<unknown>;
  contract(binding: Binding): Promise<VerifiedContract | null>;
  save(binding: Binding, observation: CostObservation, generation: number, lease: string): Promise<string>;
  release(binding: Binding, lease: string): Promise<void>;
}
/** Called by the existing 30-minute worker only after a reviewed production adapter is approved. */
export async function syncFinance(ports: SyncPorts) {
  const results = { examined: 0, applied: 0, pending: 0, failed: 0 };
  if (!await ports.enabled()) return results;
  const rows = await ports.claim(25);
  for (const binding of rows.slice(0,25)) {
    if (!await ports.enabled()) break;
    try {
      results.examined++;
      const contract = await ports.contract(binding);
      if (!contract?.reviewed) { results.pending++; continue; }
      const body = await ports.response(binding, AbortSignal.timeout(8000));
      const digest = await crypto.subtle.digest('SHA-256', new TextEncoder().encode(JSON.stringify(body)));
      const key = Array.from(new Uint8Array(digest), b => b.toString(16).padStart(2,'0')).join('');
      const observation = parseCharge(body, binding, contract, key);
      if (!observation) { results.pending++; continue; }
      const result = await ports.save(binding, observation, binding.generation, binding.lease);
      if (result === 'applied') results.applied++; else if (['duplicate','stale','conflict','incomplete'].includes(result)) results.pending++; else results.failed++;
    } catch { results.failed++; }
    finally { await ports.release(binding, binding.lease); }
  }
  return results;
}
