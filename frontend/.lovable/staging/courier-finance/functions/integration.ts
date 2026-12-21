/** Finance-only adapters for existing booked/webhook/status-response boundaries.
 * No serve(), env reads, provider requests, notifications or order mutations.
 * The caller must supply its authenticated SERVER client and reviewed contracts.
 */
import { parseCharge, type Binding, type VerifiedContract } from './ingestion';
import type { CostObservation } from '../ledger';
interface Result { data: unknown; error: unknown }
interface Query extends PromiseLike<Result> { select(columns:string):Query; eq(field:string,value:unknown):Query; maybeSingle():Query }
export interface ServerClient {
 from(name:string):Query;
 rpc(name:string,args:Record<string,unknown>):PromiseLike<Result>;
}
interface Gate { enabled:boolean; generation:number }
export function financeIntegration(client:ServerClient, contracts:readonly VerifiedContract[]) {
 const gate=async(accountId:string):Promise<Gate|null>=>{
  const r=await client.from('courier_finance_accounts').select('enabled,generation').eq('account_id',accountId).maybeSingle();
  if(r.error)throw new Error('finance_gate_unavailable');return r.data as Gate|null;
 };
 const binding=async(accountId:string,provider:string,cid:string):Promise<Binding|null>=>{
  const r=await client.from('courier_finance_parcels').select('id,order_id,account_id,provider,consignment_id').eq('account_id',accountId).eq('provider',provider).eq('consignment_id',cid).maybeSingle();
  if(r.error)throw new Error('finance_binding_unavailable');
  const p=r.data as {id:string;order_id:string;account_id:string;provider:Binding['provider'];consignment_id:string}|null;
  return p?{parcelId:p.id,orderId:p.order_id,accountId:p.account_id,provider:p.provider,consignmentId:p.consignment_id}:null;
 };
 const save=async(b:Binding,o:CostObservation,generation:number,lease:string|null):Promise<string>=>{
  const r=await client.rpc('courier_finance_record',{_parcel:b.parcelId,_account:b.accountId,_generation:generation,_kind:'actual',_source:o.source,_key:o.eventKey,_at:o.eventAt,_reference:o.evidenceReference,_value:o.charge,_lease:lease});
  if(r.error)throw new Error('finance_save_unavailable');return String(r.data);
 };
 return {
  gate,binding,save,
  /** Run after successful non-ambiguous booking. Never register an uncertain/failed booking. */
  async onBooked(b:Omit<Binding,'parcelId'>,reference:string) {
   const g=await gate(b.accountId);if(!g?.enabled)return 'disabled';
   const r=await client.rpc('courier_finance_register',{_order:b.orderId,_account:b.accountId,_provider:b.provider,_cid:b.consignmentId,_reference:reference});
   if(r.error)throw new Error('finance_registration_unavailable');return String(r.data);
  },
  /** Existing handler verifies bearer/account/invoice before passing this trusted context.
   * Return finance result separately: no status, SMS, stock or booking changes.
   */
  async onVerifiedResponse(b:Binding,channel:'api'|'webhook',body:unknown,eventKey:string,generation:number,lease:string|null=null) {
   const g=await gate(b.accountId);if(!g?.enabled||g.generation!==generation)return 'disabled';
   const stored=await binding(b.accountId,b.provider,b.consignmentId);
   if(!stored||stored.orderId!==b.orderId||stored.parcelId!==b.parcelId)return 'binding_invalid';
   const contract=contracts.find(c=>c.accountId===b.accountId&&c.provider===b.provider&&c.channel===channel&&c.reviewed)??null;
   const observation=parseCharge(body,b,contract,eventKey);
   if(!observation)return 'no_verified_charge';
   return save(b,observation,generation,lease);
  },
 };
}
